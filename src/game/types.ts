// Spelets tillstånd som klienterna ser det. Samma form från SupabaseTransport och LocalTransport.
// Inget här innehåller lösningen eller falska markeringar; de finns bara i Reveal (efter avslöjandet)
// och i spelarens egen RoleCard.
import type { Lang, Localized } from '../engine/world';
import type { Role } from '../engine/types';

export type Phase = 'lobby' | 'intro' | 'play' | 'discuss' | 'vote' | 'detention' | 'reveal';
export const PHASES: readonly Phase[] = ['lobby', 'intro', 'play', 'discuss', 'vote', 'detention', 'reveal'];

/** Fasernas ungefärliga längd i sekunder (nedräkningen stannar på 0:00 och låser inget). */
export type PhaseDurations = Record<Exclude<Phase, 'lobby' | 'reveal'>, number>;
export const DEFAULT_DURATIONS: PhaseDurations = { intro: 240, play: 60, discuss: 180, vote: 60, detention: 60 };

/**
 * Alltid 5 omgångar, en per iakttagelse, vid alla spelarantal (Victor 30 dec; ersätter "7 vid 4 spelare").
 * Efter sista omgången följer slutröstningen: fasen 'vote' med round = ROUNDS + 1 (se isFinalVote).
 */
export const ROUNDS = 5;

/** Valfritt platsnamn och adress som värden skriver när spelet skapas (punkt 5, 31 dec). */
export const PLACE_MAX = 40;
export const ADDRESS_MAX = 60;

/** En karaktär som servern kan dela ut: karaktärens id och dess kännetecken (prop-sticker). */
export interface CastSlot {
  charId: string;
  sticker: string;
}

/** En rad som den visas på tidslinjen: färdigrenderad på båda språken, utan metadata. */
export interface PublicLine {
  room: string;
  room2?: string;
  /** Tidsintervall som tidsfrasen anger (för filter), i festminuter. Inte den sanna tiden. */
  from: number;
  to: number;
  text: Localized;
}

/** En av spelarens egna rader. `isFalse` finns bara hos mördaren och medhjälparen (de vet vilka som är falska). */
export interface OwnLine extends PublicLine {
  id: string;
  isFalse?: boolean;
}

export interface RoleCard {
  charId: string;
  role: Role;
  lines: OwnLine[];
  /** Mördaren: medhjälparens spelare. Medhjälparen: mördarens spelare. */
  partnerId?: string;
  /** Bara mördaren: vapen, rum och mordminut. */
  murder?: { weaponId: string; room: string; minute: number };
}

export interface PublicPlayer {
  id: string;
  name: string;
  lang: Lang;
  isHost: boolean;
  /** Karaktären är offentlig (namnet syns i raderna); rollen är det inte. */
  charId: string | null;
  sticker: string | null;
  ready: boolean;
  hasSelfie: boolean;
  /** Bot (31 dec): värden fyllde ut spelet. Lägger sin rad automatiskt, är alltid klar och röstar inte. */
  isBot?: boolean;
}

export type BallotAction = 'detain' | 'keep' | 'convict';
export interface Ballot {
  action: BallotAction;
  target?: string;
}

/**
 * detain-only: omgång 1. choice: omgång 2–5, häkta annan eller behåll (ingen dom mitt i spelet).
 * final: slutröstningen efter sista omgången, alla som inte sitter häktade pekar ut mördaren.
 */
export type VoteKind = 'detain-only' | 'choice' | 'final';

export type VoteResult =
  | { kind: 'detain'; target: string; votes: number }
  | { kind: 'none'; reason: 'tie' | 'novotes' }
  | { kind: 'keep' }
  /** Slutröstningen: flest röster döms, ingen majoritet krävs. */
  | { kind: 'convicted'; target: string; votes: number }
  /** Slutröstningen blev lika eller tom: ingen döms och mördaren vinner. */
  | { kind: 'undecided'; reason: 'tie' | 'novotes' };

export interface Detention {
  round: number;
  playerId: string;
  /** Frågan: rum + tidsfönster (festminuter). Saknas tills värden ställt den. */
  question: { room: string; from: number; to: number } | null;
  /** Det tvingade kortet, samma kortstil för alla. */
  card: Localized | null;
}

export interface PublicGame {
  id: string;
  code: string;
  worldId: string;
  phase: Phase;
  round: number;
  maxRounds: number;
  plannedPlayers: number;
  durations: PhaseDurations;
  /** Epok-ms. */
  phaseStartedAt: number | null;
  startedAt: number | null;
  detainedId: string | null;
  victimId: string | null;
  /** Gruppens gemensamma tidsfönster för mordet (festminuter). */
  window: { from: number; to: number } | null;
  lastResult: VoteResult | null;
  detention: Detention | null;
  outcome: 'group' | 'murderer' | null;
  convictedId: string | null;
  /** Epok-ms då värden pausade; null när spelet går. Nedräkningar står still under pausen. */
  pausedAt?: number | null;
  /** Värdens platsnamn (trimmat, högst PLACE_MAX tecken) eller null: då gäller världens namn. */
  place?: string | null;
  /** Värdens adress (trimmad, högst ADDRESS_MAX tecken) eller null: då visas ingen adress. */
  address?: string | null;
}

/** En väntande återanslutning (B21): någon vill ta tillbaka spelarens plats. */
export interface RejoinRequest {
  id: string;
  playerId: string;
}

export interface TimelineEntry {
  id: string;
  playerId: string;
  round: number;
  line: PublicLine;
}

export interface VoteStatus {
  round: number;
  kind: VoteKind;
  voted: number;
  eligible: number;
  /** Bara den egna rösten, så att den går att ändra. */
  mine: Ballot | null;
}

export interface GameSnapshot {
  game: PublicGame;
  players: PublicPlayer[];
  /** I gruppens gemensamma ordning. */
  timeline: TimelineEntry[];
  vote: VoteStatus | null;
  /** Serverns klocka (ms) när tillståndet hämtades, så att alla mobiler räknar ned mot samma 0:00. */
  serverNow?: number;
  /** Väntande återanslutningar som värden (eller, för värden själv, en annan spelare) ska släppa in. */
  rejoins?: RejoinRequest[];
}

export interface Reveal {
  murdererId: string;
  accompliceId: string | null;
  weaponId: string;
  murderRoom: string;
  murderMinute: number;
  solutionWindow: { from: number; to: number };
  victimId: string;
  /** Offrets kväll: rum, minuter och sällskap (spelar-id). */
  victimTimeline: { room: string; from: number; to: number; with: string[] }[];
  /** Spelare -> karaktär och roll. */
  roles: Record<string, { charId: string; role: Role }>;
  /** Id:n på tidslinjens rader (entry-id) som var falska. */
  falseEntryIds: string[];
}

export interface Session {
  gameId: string;
  code: string;
  playerId: string;
  playerToken: string;
  hostToken?: string;
}

/**
 * En återanslutning som väntar på godkännande: samma form som en session, men tokens gäller först när värden
 * släppt in spelaren igen (då byts spelarens token på servern och den gamla slutar gälla).
 */
export interface RejoinTicket extends Session {
  requestId: string;
}

export interface CreateGameInput {
  name: string;
  lang: Lang;
  plannedPlayers: number;
  worldId: string;
  durations?: Partial<PhaseDurations>;
  /** Valfritt platsnamn och adress (punkt 5). Tomt = världens namn respektive ingen adress. */
  place?: string;
  address?: string;
  /**
   * Karaktärerna servern får dela ut (punkt 8, 31 dec): servern ger varje spelare en på måfå när hen går med,
   * en per kännetecken. Saknas den hämtar transporten världens (castPool i src/engine/world.ts).
   */
  cast?: CastSlot[];
}

/** Det värden laddar upp när spelet startar. Lösningen ligger bara i `reveal` och `falseLineIds`. */
export interface SeedPayload {
  seed: string;
  victimId: string;
  assignments: { playerId: string; charId: string; sticker: string }[];
  secrets: { playerId: string; role: RoleCard; forced: ForcedCardTable }[];
  /** Spelarid för mördaren (för domen); resten av lösningen ligger i reveal. */
  murdererId: string;
  /** Rad-id (spelarnas OwnLine.id) som är falska. */
  falseLineIds: string[];
  reveal: Omit<Reveal, 'falseEntryIds'>;
}

/** Förberäknade tvingade kort: nyckel "rum|från|till" -> kandidater (olika mallar) i ordning. */
export type ForcedCardTable = Record<string, { t: string; text: Localized }[]>;
