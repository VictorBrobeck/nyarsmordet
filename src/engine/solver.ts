// Lösaren: får synliga rader (sanna och falska blandade, utan att veta vilka som är falska)
// och avgör om mordrum, vapen, mordfönster och mördare går att härleda entydigt.
//
// 1. Rader som placerar samma person i olika rum vid samma tid krockar. Sanna rader krockar aldrig
//    med varandra, så varje krock innehåller minst en lögn.
// 2. Lösaren stryker minsta möjliga mängd rader så att resten är motsägelsefri (minsta hörntäckning
//    per krockkomponent). Finns flera lika små alternativ prövas alla; svaret måste bli detsamma.
// 3. Ur kvarvarande rader: rummet där offret hittades, tidsfönstret [senast sedd levande / ljud,
//    ljud / hittad död], vapnet (ljud ∩ saknat föremål) och den enda personen som placeras i
//    mordrummet inom fönstret.
// 4. Vaga signalement ("någon i mörka kläder") passar flera. De som andra vittnen placerar någon
//    annanstans just då stryks (egna påståenden räknas inte, lögnare ljuger om sig själva); flera
//    vaga iakttagelser i mordrummet korsas (samma person). Svaret måste bli exakt en person.
import { overlaps, type Interval } from './core';
import { linesConflict, parseLine, type LineContext, type MaybeClaim, type ParsedLine } from './lines';
import type { Observation } from './types';

/** Hur långt före fönstret en närvaro i mordrummet fortfarande räknas som misstänkt. */
export const PRESENCE_LEAD = 5;
const MAX_COMPONENT = 14;
const MAX_BRANCHES = 64;

export interface SolveOutcome {
  murderRoom: string;
  murdererId: string;
  weaponId: string;
  window: Interval;
}

export interface SolverResult {
  solved: boolean;
  reason?: string;
  outcome?: SolveOutcome;
  /** Rader som stryks i alla alternativ (avslöjade lögner). */
  refuted: string[];
  branches: number;
}

export interface SolverOptions {
  windowMax: number;
}

export function solve(lines: readonly Observation[], ctx: LineContext, opts: SolverOptions): SolverResult {
  const parsed = lines.map((l) => parseLine(l, ctx));
  const covers = conflictCovers(parsed);
  if (!covers) return { solved: false, reason: 'för många krockar', refuted: [], branches: 0 };

  const combos = combinations(covers);
  if (combos.length > MAX_BRANCHES) return { solved: false, reason: 'för tvetydigt', refuted: [], branches: combos.length };

  let first: SolveOutcome | undefined;
  for (const removed of combos) {
    const kept = parsed.filter((p) => !removed.has(p.obs.id));
    const res = evaluate(kept, opts);
    if (typeof res === 'string') return { solved: false, reason: res, refuted: [], branches: combos.length };
    if (!first) first = res;
    else if (res.murdererId !== first.murdererId || res.murderRoom !== first.murderRoom || res.weaponId !== first.weaponId) {
      return { solved: false, reason: 'alternativa tolkningar ger olika svar', refuted: [], branches: combos.length };
    }
  }
  const refuted = [...(combos[0] ?? new Set<string>())].filter((id) => combos.every((c) => c.has(id)));
  return { solved: true, outcome: first, refuted, branches: combos.length };
}

/** Minsta hörntäckningar per krockkomponent, eller null om en komponent är orimligt stor. */
function conflictCovers(parsed: readonly ParsedLine[]): string[][][] | null {
  const n = parsed.length;
  const adj: number[][] = parsed.map(() => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (linesConflict(parsed[i] as ParsedLine, parsed[j] as ParsedLine)) {
        (adj[i] as number[]).push(j);
        (adj[j] as number[]).push(i);
      }
    }
  }
  const seen = new Array<boolean>(n).fill(false);
  const result: string[][][] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || (adj[s] as number[]).length === 0) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = true;
    while (stack.length > 0) {
      const v = stack.pop() as number;
      comp.push(v);
      for (const w of adj[v] as number[]) if (!seen[w]) {
        seen[w] = true;
        stack.push(w);
      }
    }
    if (comp.length > MAX_COMPONENT) return null;
    result.push(minimumCovers(comp, adj).map((cover) => cover.map((i) => (parsed[i] as ParsedLine).obs.id)));
  }
  return result;
}

function minimumCovers(comp: readonly number[], adj: readonly number[][]): number[][] {
  const edges: [number, number][] = [];
  for (const v of comp) for (const w of adj[v] as number[]) if (v < w) edges.push([v, w]);
  const k = comp.length;
  for (let size = 1; size <= k; size++) {
    const found: number[][] = [];
    const pick = (start: number, chosen: number[]) => {
      if (chosen.length === size) {
        const set = new Set(chosen);
        if (edges.every(([a, b]) => set.has(a) || set.has(b))) found.push([...chosen]);
        return;
      }
      for (let i = start; i < k; i++) pick(i + 1, [...chosen, comp[i] as number]);
    };
    pick(0, []);
    if (found.length > 0) return found;
  }
  return [comp.slice()];
}

function combinations(covers: readonly string[][][]): Set<string>[] {
  let acc: Set<string>[] = [new Set()];
  for (const options of covers) {
    const next: Set<string>[] = [];
    for (const base of acc) for (const opt of options) next.push(new Set([...base, ...opt]));
    acc = next;
    if (acc.length > MAX_BRANCHES) return acc;
  }
  return acc;
}

/** Härledning ur en motsägelsefri mängd rader. Returnerar en felorsak som text om något saknas. */
export function evaluate(kept: readonly ParsedLine[], opts: SolverOptions): SolveOutcome | string {
  const rooms = new Set(kept.filter((p) => p.deadRoom).map((p) => p.deadRoom as string));
  if (rooms.size !== 1) return rooms.size === 0 ? 'mordrummet okänt' : 'flera mordrum';
  const murderRoom = [...rooms][0] as string;

  const window = deriveWindow(kept, murderRoom);
  if (typeof window === 'string') return window;
  if (window.to - window.from > opts.windowMax) return 'fönstret för brett';

  const weapon = deriveWeapon(kept);
  if (!weapon) return 'vapnet okänt';

  const who = identifyPresent(kept, murderRoom, window);
  if (typeof who === 'string' && who.startsWith('!')) return who.slice(1);
  return { murderRoom, murdererId: who, weaponId: weapon, window };
}

/** Rör påståendet mordrummet strax före eller inom fönstret? */
function inRoomNear(rooms: readonly string[], iv: Interval, murderRoom: string, window: Interval): boolean {
  return rooms.includes(murderRoom) && iv.from < window.to && iv.to > window.from - PRESENCE_LEAD;
}

/** Kandidaterna i ett vagt signalement som ingen annans rad placerar någon annanstans under intervallet. */
export function narrow(m: MaybeClaim, kept: readonly ParsedLine[]): string[] {
  return m.cands.filter(
    (c) => !kept.some((p) => p.claims.some((cl) => !cl.self && cl.who === c && overlaps(cl.iv, m.iv) && !cl.rooms.some((r) => m.rooms.includes(r)))),
  );
}

/**
 * Den enda personen i mordrummet strax före eller inom fönstret, ur entydiga påståenden och vaga
 * signalement (efter strykning och korsning). Felorsak med "!" först.
 */
export function identifyPresent(kept: readonly ParsedLine[], murderRoom: string, window: Interval): string {
  const definite = new Set(presentDefinite(kept, murderRoom, window));
  const sets: string[][] = [];
  for (const p of kept) {
    if (!p.maybe || !inRoomNear(p.maybe.rooms, p.maybe.iv, murderRoom, window)) continue;
    const left = narrow(p.maybe, kept);
    if (left.length === 1) definite.add(left[0] as string);
    else if (left.length > 1) sets.push(left);
  }
  if (definite.size > 1) return '!flera misstänkta på plats';
  if (definite.size === 1) {
    const m = [...definite][0] as string;
    return sets.every((s) => s.includes(m)) ? m : '!flera misstänkta på plats';
  }
  if (sets.length === 0) return '!ingen misstänkt på plats';
  const common = (sets[0] as string[]).filter((x) => sets.every((s) => s.includes(x)));
  if (common.length === 1) return common[0] as string;
  return common.length === 0 ? '!flera misstänkta på plats' : '!signalementet passar flera';
}

export function deriveWindow(kept: readonly ParsedLine[], murderRoom: string): Interval | string {
  const lows: number[] = [];
  const highs: number[] = [];
  for (const p of kept) {
    if (p.aliveUntil !== undefined) lows.push(p.aliveUntil);
    if (p.deadFrom !== undefined) highs.push(p.deadFrom);
    if (p.sound && p.sound.sources.has(murderRoom)) {
      lows.push(p.sound.iv.from);
      highs.push(p.sound.iv.to);
    }
  }
  if (lows.length === 0 || highs.length === 0) return 'fönstret obegränsat';
  const from = Math.max(...lows);
  const to = Math.min(...highs);
  if (from > to) return 'fönstret motsägelsefullt';
  return { from, to };
}

export function deriveWeapon(kept: readonly ParsedLine[]): string | undefined {
  const sets: Set<string>[] = [];
  const missing = new Set(kept.filter((p) => p.missingWeapon).map((p) => p.missingWeapon as string));
  if (missing.size > 0) sets.push(missing);
  for (const p of kept) if (p.sound && p.sound.weapons.length > 0) sets.push(new Set(p.sound.weapons));
  if (sets.length === 0) return undefined;
  const [head, ...rest] = sets as [Set<string>, ...Set<string>[]];
  const common = [...head].filter((w) => rest.every((s) => s.has(w)));
  return common.length === 1 ? common[0] : undefined;
}

/** Personer som entydiga påståenden placerar i mordrummet strax före eller inom fönstret. */
function presentDefinite(kept: readonly ParsedLine[], murderRoom: string, window: Interval): string[] {
  const who = new Set<string>();
  for (const p of kept) {
    for (const c of p.claims) {
      if (c.who === 'victim') continue;
      if (inRoomNear(c.rooms, c.iv, murderRoom, window)) who.add(c.who);
    }
  }
  return [...who];
}

/** Alla som raderna kan placera i mordrummet strax före eller inom fönstret (även via vaga signalement). */
export function presentInRoom(kept: readonly ParsedLine[], murderRoom: string, window: Interval): string[] {
  const who = new Set(presentDefinite(kept, murderRoom, window));
  for (const p of kept) {
    if (p.maybe && inRoomNear(p.maybe.rooms, p.maybe.iv, murderRoom, window)) for (const c of narrow(p.maybe, kept)) who.add(c);
  }
  return [...who];
}

/** Hjälp för tester och avslöjandet: tolka rader en gång. */
export function parseAll(lines: readonly Observation[], ctx: LineContext): ParsedLine[] {
  return lines.map((l) => parseLine(l, ctx));
}
