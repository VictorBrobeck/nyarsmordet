// Datamodell för ett genererat fall. Allt är strukturerad data; text skapas först vid rendering (render.ts).
import type { Interval } from './core';
import type { ObservationType } from './world';

export type Role = 'murderer' | 'accomplice' | 'innocent';

/** Hur en tid skrivs: tidsfras + antingen klockslag (exact/approx) eller ankare (relative). */
export interface TimeRef {
  phraseId: string;
  /** Visat klockslag i festminuter (exact/approx). För exact kan ägarens klocka gå fel. */
  minute?: number;
  anchorId?: string;
}

/** Ett av personens kännetecken i en rad: den exakta frasen eller den vagare gruppfrasen (`broad`). */
export interface TraitRef {
  id: string;
  broad?: boolean;
}

/**
 * Person i en rad: namn (bara i sociala rader utanför mordets nyckelögonblick) eller signalement,
 * ett eller två kännetecken. Med flera kännetecken syftar raden på den som har alla.
 */
export interface PersonRef {
  charId: string;
  via: 'name' | 'trait';
  traits?: TraitRef[];
}

export interface Observation {
  id: string;
  ownerId: string;
  type: ObservationType;
  /** Mall-id ur observationTemplates, eller tomt när raden kommer ur redHerrings[] (se herringId). */
  templateId: string;
  herringId?: string;
  time: TimeRef;
  room: string;
  room2?: string;
  person?: PersonRef;
  /** {object}: id på vapen eller föremål. */
  objectId?: string;
  /** {sound}: vapnet vars ljud hördes. */
  weaponId?: string;
}

export type ClueKind = 'lastSeen' | 'sound' | 'foundDead' | 'murdererPresence' | 'weaponMissing';
export const CLUE_KINDS: readonly ClueKind[] = ['lastSeen', 'sound', 'foundDead', 'murdererPresence', 'weaponMissing'];

/**
 * Varför raden finns. clue/false/witness/decoy/lure/alibi är avgörande eller nära mordet och skrivs alltid
 * med signalement; herring = röd tråd; suspicion = startmisstanke; social = namngivet möte; generic = utfyllnad.
 */
export type LinePurpose = 'clue' | 'false' | 'witness' | 'decoy' | 'lure' | 'alibi' | 'suspicion' | 'herring' | 'social' | 'generic';

/** Hemlig metadata per rad. Lämnar aldrig värden före avslöjandet. */
export interface LineMeta {
  purpose: LinePurpose;
  isFalse: boolean;
  clue?: ClueKind;
  /** För falska rader: id på sanna rader som motsäger dem. */
  contradictedBy?: string[];
}

export interface CastMember {
  charId: string;
  role: Role;
  /** Minuter som personens klocka går fel (0 = rätt). Påverkar bara exakta klockslag. */
  clockSkew: number;
}

export interface VictimSegment {
  room: string;
  from: number;
  to: number;
  with: string[];
}

export interface HerringEvent {
  herringId?: string;
  templateId?: string;
  room: string;
  minute: number;
  personId?: string;
  objectId?: string;
}

export interface CaseSolution {
  murdererId: string;
  accompliceId?: string;
  weaponId: string;
  murderRoom: string;
  murderMinute: number;
  /** Tidsfönstret som lösaren härleder ur alla sanna rader. */
  window: Interval;
}

export interface GeneratedCase {
  seed: string;
  worldId: string;
  difficulty: Difficulty;
  playerCount: number;
  attempts: number;
  cast: CastMember[];
  victimId: string;
  solution: CaseSolution;
  discoveryMinute: number;
  weaponRoom: string;
  lastSeenRoom: string;
  exitRoom: string;
  noAlibi: string[];
  decoys: string[];
  /** Oskyldiga utan alibi som syns gå till/från mordrummet strax före fönstret (lockrader). */
  lures: string[];
  /** Alla rader, 5 per spelare, sorterade per ägare och tid. */
  observations: Observation[];
  meta: Record<string, LineMeta>;
  /** Startmisstankar: vilka 1–2 andra varje spelares rader pekar mot. */
  suspicions: Record<string, string[]>;
  /** Rum per minut: index i world.house.rooms, per person (charId) och "victim". */
  positions: Record<string, number[]>;
  victimTimeline: VictimSegment[];
  herrings: HerringEvent[];
  /**
   * Sant när fallet kommer ur generatorns kompakta reservnivå (COMPACT_FALLBACK): de strikta kraven gick inte
   * att uppfylla med 5 rader per spelare (i praktiken vid 4 spelare, OPEN-QUESTIONS B10).
   */
  compact?: boolean;
}

export type Difficulty = 'easy' | 'medium';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium'];
export const DEFAULT_DIFFICULTY: Difficulty = 'medium';

export interface GenerateOptions {
  players: number;
  seed: string | number;
  /** Svårighetsnivå (difficulty.ts). Standard: medium. */
  difficulty?: Difficulty;
  config?: Partial<EngineConfig>;
  /** Karaktärerna spelarna valt i lobbyn (en per spelare, olika prop-stickers). Annars slumpas de. */
  cast?: readonly string[];
}

/** Allt som är justerbart. Standardvärden i DEFAULT_CONFIG (generator.ts). */
export interface EngineConfig {
  /** Iakttagelser per spelare (Victors testspel 1: 5). */
  observationsPerPlayer: number;
  /** Hur många spelare som har varje avgörande pusselbit (beslut 29 dec: 2). */
  clueHolders: number;
  /** Hur många oskyldiga som minst ska ha en sann rad som motsäger varje falsk rad (2). */
  falseLineWitnesses: number;
  /** Fallet ska gå att lösa även när vilken enskild spelare som helst sitter häktad. */
  requireDetainedSolvable: boolean;
  /** Medhjälpare finns från detta antal spelare (spec: 9, kan sänkas till 8). */
  accompliceMinPlayers: number;
  falseLinesMurderer: [number, number];
  falseLinesAccomplice: number;
  maxAttempts: number;
  /** Andel oskyldiga utan matchande rad som får ett tvetydigt kort i stället för "inga iakttagelser". */
  innocentAmbiguousRate: number;
  /** Max bredd (min) på ett härlett mordfönster för att räknas som bestämt. */
  windowMax: number;
}
