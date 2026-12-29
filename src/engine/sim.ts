// Simulering av kvällen minut för minut.
// Generatorn lägger fasta åtaganden (hemliga ärenden, mordet, vittnen) och förbjudna zoner;
// resten av tiden vandrar alla mellan intilliggande rum, med dragning mot festens nav (salongen).
import type { Rng } from './core';
import { shortestPath, type WorldIndex } from './world';

/** Personen är i rummet under [from, to). */
export interface Commitment {
  room: string;
  from: number;
  to: number;
}

/** Ingen utom `allowed` får vara i rummet under [from, to). */
export interface ForbiddenZone {
  room: string;
  from: number;
  to: number;
  allowed: ReadonlySet<string>;
}

/** Minuter per steg mellan rum när någon måste hinna fram. */
const STEP_MINUTES = 2;

export class SimulationError extends Error {}

/** Rumsindex per minut 0..duration för varje person. */
export type Positions = Map<string, Int16Array>;

export function simulateEvening(
  idx: WorldIndex,
  people: readonly string[],
  commitments: ReadonlyMap<string, readonly Commitment[]>,
  forbidden: readonly ForbiddenZone[],
  rng: Rng,
): Positions {
  const roomIndex = new Map(idx.roomIds.map((id, i) => [id, i]));
  const out: Positions = new Map();
  for (const person of people) {
    const rooms = scheduleFor(idx, person, commitments.get(person) ?? [], forbidden, rng.fork(person));
    out.set(person, Int16Array.from(rooms, (r) => roomIndex.get(r) ?? -1));
  }
  return out;
}

function scheduleFor(
  idx: WorldIndex,
  person: string,
  commits: readonly Commitment[],
  forbidden: readonly ForbiddenZone[],
  rng: Rng,
): string[] {
  const D = idx.duration;
  const pos: string[] = new Array<string>(D + 1).fill(idx.hub);
  const sorted = [...commits].sort((a, b) => a.from - b.from);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1] as Commitment;
    const cur = sorted[i] as Commitment;
    if (cur.from < prev.to) throw new SimulationError(`${person}: överlappande åtaganden`);
  }
  const blocked = (room: string, t: number) =>
    forbidden.some((f) => f.room === room && f.from <= t && t < f.to && !f.allowed.has(person));
  const dwell = (room: string) => (room === idx.hub ? rng.int(18, 45) : rng.int(8, 28));
  const dist = (from: string, to: string, t: number) => {
    const p = shortestPath(idx, from, to, (r) => blocked(r, t));
    return p ? p.length - 1 : Number.POSITIVE_INFINITY;
  };

  const walk = (from: number, to: number, start: string, target: string | null): string => {
    let cur = start;
    let nextMove = from + dwell(cur);
    for (let t = from; t < to; t++) {
      pos[t] = cur;
      if (t + 1 >= to) break;
      const next = t + 1;
      const remaining = to - next;
      if (target && remaining <= idx.roomIds.length * STEP_MINUTES + 8) {
        const path = shortestPath(idx, cur, target, (r) => blocked(r, next));
        const hops = path ? path.length - 1 : Number.POSITIVE_INFINITY;
        if (cur === target && remaining <= 8 && !blocked(cur, next)) continue;
        if (path && hops > 0 && remaining <= hops * STEP_MINUTES + 1) {
          cur = path[1] as string;
          nextMove = next + STEP_MINUTES;
          continue;
        }
      }
      const mustLeave = blocked(cur, next) || blocked(cur, next + 3);
      if (next < nextMove && !mustLeave) continue;
      const free = (n: string) => !blocked(n, next) && !blocked(n, next + 3) && !blocked(n, next + 8);
      let options = [...(idx.adjacent.get(cur) ?? [])].filter(
        (n) => free(n) && (!target || dist(n, target, next) * STEP_MINUTES <= remaining - 1),
      );
      if (options.length === 0 && mustLeave) {
        options = [...(idx.adjacent.get(cur) ?? [])].filter((n) => !blocked(n, next));
      }
      if (options.length === 0) {
        if (blocked(cur, next)) throw new SimulationError(`${person}: fast i förbjudet rum ${cur}`);
        nextMove = next + 2;
        continue;
      }
      let choice: string;
      const towardHub = cur !== idx.hub ? shortestPath(idx, cur, idx.hub, (r) => blocked(r, next))?.[1] : undefined;
      if (towardHub && options.includes(towardHub) && rng.chance(0.55)) choice = towardHub;
      else choice = rng.pick(options);
      cur = choice;
      nextMove = next + dwell(cur);
    }
    if (target && cur !== target && !idx.adjacent.get(cur)?.has(target)) {
      throw new SimulationError(`${person}: hann inte till ${target}`);
    }
    return cur;
  };

  let cur = idx.hub;
  let t = 0;
  for (const c of sorted) {
    if (c.from > t) cur = walk(t, c.from, cur, c.room);
    else if (cur !== c.room && t > 0 && !idx.adjacent.get(cur)?.has(c.room)) {
      throw new SimulationError(`${person}: åtaganden utan tid att förflytta sig`);
    }
    for (let m = Math.max(c.from, 0); m < Math.min(c.to, D + 1); m++) pos[m] = c.room;
    cur = c.room;
    t = Math.max(t, c.to);
  }
  if (t <= D) walk(t, D + 1, cur, null);
  return pos;
}

/** Var personen under hela [from, to] (inklusive) i något av rummen? */
export function staysIn(
  pos: Int16Array | readonly number[],
  roomIdx: ReadonlySet<number>,
  from: number,
  to: number,
): boolean {
  if (from < 0 || to >= pos.length || from > to) return false;
  for (let t = from; t <= to; t++) if (!roomIdx.has(pos[t] as number)) return false;
  return true;
}

/** Var personen någon gång under [from, to] i rummet? */
export function visits(pos: Int16Array | readonly number[], room: number, from: number, to: number): boolean {
  for (let t = Math.max(0, from); t <= Math.min(to, pos.length - 1); t++) if (pos[t] === room) return true;
  return false;
}

/** Sammanhängande vistelser: [{room, from, to}] med inklusive to. */
export function runs(pos: Int16Array | readonly number[]): { room: number; from: number; to: number }[] {
  const out: { room: number; from: number; to: number }[] = [];
  let start = 0;
  for (let t = 1; t <= pos.length; t++) {
    if (t === pos.length || pos[t] !== pos[start]) {
      out.push({ room: pos[start] as number, from: start, to: t - 1 });
      start = t;
    }
  }
  return out;
}
