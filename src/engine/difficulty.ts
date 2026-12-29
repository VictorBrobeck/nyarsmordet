// Svårighetsnivåer som parameterprofiler. Värden väljer nivå i lobbyn; alla knappar finns här.
// Hårda kraven (lösbart med alla rader och med valfri enskild häktad, 2 innehavare per avgörande
// pusselbit) gäller på alla nivåer. En ny nivå ('hard') läggs till som en rad i DIFFICULTY_PROFILES
// och i typen Difficulty (types.ts).
import type { Difficulty } from './types';

export interface DifficultyProfile {
  /**
   * Hur raderna om mördaren vid mordrummet beskriver hen:
   * 'unique' = exakta kännetecken (ett eller två i samma rad), 'broad' = vaga gruppfraser som flera
   * i spelet delar, så att raden måste korsas mot andra rader (alibin, fler kännetecken).
   */
  murdererRef: 'unique' | 'broad';
  /** Andel rader om mördaren med två kännetecken i samma rad (easy: tydligare signalement). */
  doubleTraitRate: number;
  /** Andel vardagliga signalement som skrivs med gruppfrasen, så att vaga avgörande rader inte sticker ut. */
  broadGenericRate: number;
  /** Medel, från 8 spelare: sannolikhet att göra om ett försök där mördarens närvarorad bara kan peka ut hen. */
  uniqueRetry: number;
  /** Lockrader: oskyldiga utan alibi som syns gå från mordrummet strax före mordfönstret (högst). */
  lures: number;
  /** Röda trådar utöver minimum (1, och 2 från 9 spelare). */
  extraHerrings: number;
  /** Namngivna sociala rader (pratade/skålade/dansade med X) per spelare, högst. */
  namedSocialMax: number;
  /** Utfyllnad (vardagliga rader långt från mordet) per spelare, högst. Gäller inte dem som inte får rader nära mordet. */
  maxFillerPerPlayer: number;
  /**
   * Största andel av spelets rader i ett och samma rum (Lekas L1: 89 av 140 i salongen). Utfyllnaden lägger
   * sig i mindre använda rum när taket nås; rader som pusslet kräver räknas men stoppas aldrig.
   */
  roomShareMax: number;
  /** Tidiga vardagliga rader (en timme eller mer före mordet) per spelare, högst. */
  earlyGenericMax: number;
  /** Sannolikhet att en vardaglig rad läggs runt mordet (blir ett alibi) i stället för var som helst på kvällen. */
  criticalBias: number;
  /** Vikter för tidsfraser: exakta klockslag (aldrig nära mordet), ungefärliga, relativa till ankare. */
  phraseWeights: { exact: number; approx: number; relative: number };
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  easy: {
    murdererRef: 'unique',
    doubleTraitRate: 0.5,
    broadGenericRate: 0,
    uniqueRetry: 0,
    lures: 0,
    extraHerrings: 0,
    namedSocialMax: 3,
    maxFillerPerPlayer: 3,
    roomShareMax: 0.4,
    earlyGenericMax: 2,
    criticalBias: 0.75,
    phraseWeights: { exact: 1, approx: 1, relative: 2.5 },
  },
  medium: {
    murdererRef: 'broad',
    doubleTraitRate: 0,
    broadGenericRate: 0.35,
    uniqueRetry: 0.95,
    lures: 2,
    extraHerrings: 1,
    namedSocialMax: 1,
    maxFillerPerPlayer: 3,
    roomShareMax: 0.4,
    earlyGenericMax: 3,
    criticalBias: 0.6,
    phraseWeights: { exact: 1, approx: 2, relative: 1 },
  },
};

export function difficultyProfile(d: Difficulty | undefined): DifficultyProfile {
  return DIFFICULTY_PROFILES[d ?? 'medium'];
}

/** Röda trådar som alltid ska finnas: minst 1, minst 2 från 9 spelare, plus nivåns extra. */
export function herringTarget(players: number, profile: DifficultyProfile): number {
  return (players >= 9 ? 2 : 1) + (players >= 6 ? profile.extraHerrings : 0);
}

/** Lockrader: små sällskap (4–5) har för få fria rader och vittnen för mer än en. */
export function lureTarget(players: number, profile: DifficultyProfile): number {
  return players <= 5 ? Math.min(1, profile.lures) : profile.lures;
}
