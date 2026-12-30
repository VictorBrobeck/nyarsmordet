// Nätverket bakom ett gränssnitt. Servern äger tillståndet; klienterna anropar RPC:er och hämtar om
// tillståndet när de får en "ändrat"-signal (Supabase Realtime Broadcast, eller BroadcastChannel lokalt).
//
// Två implementationer med samma semantik:
//   SupabaseTransport (src/net/supabase.ts): Postgres-RPC:er med per-spelare-token, RLS deny-all.
//   LocalTransport (src/net/local.ts): samma regler i TypeScript (src/net/local-server.ts) över en delad
//     lagring – minne i tester, localStorage + BroadcastChannel mellan flikar. INTE en säkerhetsgräns.
//
// Säkerhetsmodell (Supabase): spelarens roll och egna rader nås bara med spelarens token; lösningen och
// falska markeringar lämnas ut först i fasen 'reveal'; röster räknas utan att lagra vem som röstade på vem
// i läsbar form.
import type { Lang } from '../engine/world';
import type { Ballot, CreateGameInput, GameSnapshot, Reveal, RoleCard, SeedPayload, Session } from '../game/types';

export type Unsubscribe = () => void;

/** Vad som ändrats, så att klienten vet vad den ska hämta om. */
export type ChangeKind = 'state' | 'selfies';

export type GameErrorCode =
  | 'bad-code'
  | 'bad-name'
  | 'full'
  | 'started'
  | 'forbidden'
  | 'bad-phase'
  | 'invalid'
  | 'not-found'
  | 'name-taken'
  | 'vote-closed'
  | 'sticker-taken'
  | 'network';

/** Namn jämförs utan skillnad på stora/små bokstäver och extra mellanslag (samma som SQL: lower(clean_name)). */
export function nameKey(name: string): string {
  return cleanName(name).toLowerCase();
}

export class GameError extends Error {
  constructor(
    readonly code: GameErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'GameError';
  }
}

export interface GameTransport {
  readonly kind: 'supabase' | 'local';

  createGame(input: CreateGameInput): Promise<Session>;
  joinGame(code: string, name: string, lang: Lang): Promise<Session>;

  snapshot(s: Session): Promise<GameSnapshot>;
  /** Bara den egna rollen; null före start. */
  myRole(s: Session): Promise<RoleCard | null>;
  setLang(s: Session, lang: Lang): Promise<void>;
  setReady(s: Session, ready: boolean): Promise<void>;
  /** Lobbyn: väljer kännetecken (först till kvarn, sticker-taken om någon annan har det); null ångrar. */
  pickSticker(s: Session, sticker: string | null): Promise<void>;
  /** Komprimerad JPEG som data-URL (max 512 px, cirka 60 kB). */
  uploadSelfie(s: Session, dataUrl: string): Promise<void>;
  /** Selfies för spelarna i samma spel: spelar-id -> data-URL. */
  selfies(s: Session): Promise<Record<string, string>>;

  addLine(s: Session, lineId: string): Promise<void>;
  undoLine(s: Session): Promise<void>;
  /** Gruppens gemensamma ordning: alla rader i den nya ordningen. */
  reorder(s: Session, entryIds: readonly string[]): Promise<void>;
  setWindow(s: Session, from: number, to: number): Promise<void>;
  /** Röstningen låses av servern när röstfasens tid är ute (vote-closed). */
  vote(s: Session, ballot: Ballot): Promise<void>;
  /** Vilken spelare som helst: stänger röstningen om tiden är ute. true om den stängdes nu. */
  closeVoteIfDue(s: Session): Promise<boolean>;
  /** Lösningen; bara i fasen 'reveal'. */
  reveal(s: Session): Promise<Reveal>;

  // Värden
  seedCase(s: Session, payload: SeedPayload): Promise<void>;
  /** Nästa fas: intro -> play -> discuss -> vote; detention -> play (nästa omgång). */
  advance(s: Session): Promise<void>;
  /** Stänger röstningen och tillämpar resultatet (src/game/rules.ts). */
  closeVote(s: Session): Promise<void>;
  askDetention(s: Session, room: string, from: number, to: number): Promise<void>;
  /** Avslutar spelet och raderar selfies och hemligheter. */
  endGame(s: Session): Promise<void>;

  /** Signal när något ändrats, och vilka spelare som är anslutna just nu (presence). */
  subscribe(s: Session, onChange: (what: ChangeKind) => void, onPresence?: (playerIds: string[]) => void): Unsubscribe;
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const CODE_RE = /^[A-Z]{4}$/;
export const NAME_MAX = 24;
export const SELFIE_MAX_CHARS = 120_000;

export function randomCode(random: () => number = Math.random): string {
  return Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)]).join('');
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function validName(name: string): boolean {
  const n = cleanName(name);
  return n.length >= 1 && n.length <= NAME_MAX;
}
