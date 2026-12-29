// Nätverket bakom ett gränssnitt. Fas 2: SupabaseTransport (Realtime + RPC + RLS).
// Här: LocalTransport för tester, Playwright och spel i flera flikar på samma enhet.
//
// Säkerhetsmodell (gäller Supabase-implementationen): publika händelser når alla; privata meddelanden
// (roll, egna rader, tvingat kort) når bara mottagaren. Lösningen och falska markeringar skickas aldrig
// före avslöjandet. Den lokala implementationen filtrerar per mottagare men är INTE en säkerhetsgräns.
import type { Lang } from '../engine/world';

export type Unsubscribe = () => void;

export type Phase = 'lobby' | 'intro' | 'timeline' | 'discuss' | 'vote' | 'detention' | 'verdict' | 'reveal';

/** Värd -> alla. Innehåller aldrig hemlig information. */
export type PublicEvent =
  | { type: 'lobby'; players: { playerId: string; name: string; ready: boolean }[] }
  | { type: 'phase'; phase: Phase; round: number; endsAt: number | null; startedAt: number }
  | { type: 'timeline'; entries: { entryId: string; playerId: string; lineRef: string; round: number }[] }
  | { type: 'tally'; voted: number; eligible: number }
  | { type: 'detained'; playerId: string | null }
  | { type: 'reveal'; payload: unknown };

/** Värd -> en spelare. */
export type PrivateMessage =
  | { type: 'role'; payload: unknown }
  | { type: 'forcedCard'; payload: unknown };

/** Spelare -> värd. */
export type PlayerAction =
  | { type: 'ready'; playerId: string }
  | { type: 'addLine'; playerId: string; lineId: string }
  | { type: 'undoLine'; playerId: string }
  | { type: 'vote'; playerId: string; choice: string };

export interface GameTransport {
  readonly playerId: string;
  createGame(name: string, lang: Lang): Promise<{ code: string }>;
  joinGame(code: string, name: string, lang: Lang): Promise<void>;
  publish(event: PublicEvent): Promise<void>;
  sendPrivate(to: string, msg: PrivateMessage): Promise<void>;
  sendAction(action: PlayerAction): Promise<void>;
  onPublic(cb: (e: PublicEvent) => void): Unsubscribe;
  onPrivate(cb: (m: PrivateMessage) => void): Unsubscribe;
  /** Bara värden lyssnar på spelarnas handlingar. */
  onAction(cb: (a: PlayerAction) => void): Unsubscribe;
  leave(): Promise<void>;
}

// --- Lokal implementation -----------------------------------------------------

type Envelope =
  | { kind: 'public'; code: string; event: PublicEvent }
  | { kind: 'private'; code: string; to: string; msg: PrivateMessage }
  | { kind: 'action'; code: string; action: PlayerAction }
  | { kind: 'join'; code: string; playerId: string; name: string; lang: Lang };

export interface Bus {
  post(e: Envelope): void;
  subscribe(cb: (e: Envelope) => void): Unsubscribe;
}

/** Buss i samma JS-kontext (tester). */
export function memoryBus(): Bus {
  const subs = new Set<(e: Envelope) => void>();
  return {
    post: (e) => queueMicrotask(() => subs.forEach((cb) => cb(structuredClone(e)))),
    subscribe: (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
}

/** Buss mellan flikar på samma enhet (Playwright, lokal provkörning). */
export function broadcastBus(channelName = 'nyarsmordet'): Bus {
  const channel = new BroadcastChannel(channelName);
  const subs = new Set<(e: Envelope) => void>();
  channel.onmessage = (ev: MessageEvent<Envelope>) => subs.forEach((cb) => cb(ev.data));
  return {
    // BroadcastChannel levererar inte till avsändaren själv, så lokala prenumeranter får en kopia direkt.
    post: (e) => {
      channel.postMessage(e);
      queueMicrotask(() => subs.forEach((cb) => cb(structuredClone(e))));
    },
    subscribe: (cb) => {
      subs.add(cb);
      return () => {
        subs.delete(cb);
        if (subs.size === 0) channel.close();
      };
    },
  };
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';

export function randomCode(random: () => number = Math.random): string {
  return Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)]).join('');
}

export class LocalTransport implements GameTransport {
  private code: string | null = null;
  private readonly unsubs: Unsubscribe[] = [];

  constructor(
    private readonly bus: Bus,
    readonly playerId: string,
  ) {}

  async createGame(name: string, lang: Lang): Promise<{ code: string }> {
    this.code = randomCode();
    this.bus.post({ kind: 'join', code: this.code, playerId: this.playerId, name, lang });
    return { code: this.code };
  }

  async joinGame(code: string, name: string, lang: Lang): Promise<void> {
    this.code = code;
    this.bus.post({ kind: 'join', code, playerId: this.playerId, name, lang });
  }

  async publish(event: PublicEvent): Promise<void> {
    this.bus.post({ kind: 'public', code: this.requireCode(), event });
  }

  async sendPrivate(to: string, msg: PrivateMessage): Promise<void> {
    this.bus.post({ kind: 'private', code: this.requireCode(), to, msg });
  }

  async sendAction(action: PlayerAction): Promise<void> {
    this.bus.post({ kind: 'action', code: this.requireCode(), action });
  }

  onPublic(cb: (e: PublicEvent) => void): Unsubscribe {
    return this.listen((e) => e.kind === 'public' && cb(e.event));
  }

  onPrivate(cb: (m: PrivateMessage) => void): Unsubscribe {
    return this.listen((e) => e.kind === 'private' && e.to === this.playerId && cb(e.msg));
  }

  onAction(cb: (a: PlayerAction) => void): Unsubscribe {
    return this.listen((e) => e.kind === 'action' && cb(e.action));
  }

  /** Värden ser vilka som ansluter. */
  onJoin(cb: (p: { playerId: string; name: string; lang: Lang }) => void): Unsubscribe {
    return this.listen((e) => e.kind === 'join' && e.playerId !== this.playerId && cb(e));
  }

  async leave(): Promise<void> {
    this.unsubs.splice(0).forEach((u) => u());
    this.code = null;
  }

  private listen(handler: (e: Envelope) => void): Unsubscribe {
    const u = this.bus.subscribe((e) => {
      if (this.code && e.code === this.code) handler(e);
    });
    this.unsubs.push(u);
    return u;
  }

  private requireCode(): string {
    if (!this.code) throw new Error('Inte ansluten till något spel');
    return this.code;
  }
}
