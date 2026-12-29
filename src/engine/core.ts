// Grundverktyg för motorn: seedad PRNG och tidsräkning. Inga DOM-beroenden.

/** Seedad PRNG (sfc32 med splitmix-seedning). Samma seed ger alltid samma fall. */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number | string) {
    let h = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
    const next = () => {
      h = (h + 0x9e3779b9) | 0;
      let z = h;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.a = next();
    this.b = next();
    this.c = next();
    this.d = next();
    for (let i = 0; i < 12; i++) this.next();
  }

  /** Flyttal i [0, 1). */
  next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return (t >>> 0) / 4294967296;
  }

  /** Heltal i [min, max] inklusive. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: tom lista');
    return items[Math.floor(this.next() * items.length)] as T;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }

  /** Ny oberoende ström, t.ex. per försök eller per delsteg. */
  fork(label: string | number): Rng {
    return new Rng(hashString(`${this.int(0, 0x7fffffff)}:${label}`));
  }
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// --- Tid -------------------------------------------------------------------
// Internt räknas tid i "festminuter": minuter sedan meta.partyStart.
// Klockslag efter midnatt (00:30) hamnar efter 23:59 genom att räkna över dygnsgränsen.

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function clockToMinuteOfDay(clock: string): number {
  const m = clock.match(TIME_RE);
  if (!m) throw new Error(`Ogiltig tid: ${clock}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

export function makeClock(partyStart: string) {
  const start = clockToMinuteOfDay(partyStart);
  return {
    /** "23:45" -> festminut */
    toMinute(clock: string): number {
      const d = clockToMinuteOfDay(clock) - start;
      return d < 0 ? d + 1440 : d;
    },
    /** festminut -> "23:45" */
    toClock(minute: number): string {
      const total = (((start + Math.round(minute)) % 1440) + 1440) % 1440;
      const h = Math.floor(total / 60);
      const mm = total % 60;
      return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    },
  };
}
export type Clock = ReturnType<typeof makeClock>;

/** Slutet intervall i festminuter. */
export interface Interval {
  from: number;
  to: number;
}

/** Strikt överlapp: intervall som bara nuddar varandra i en ändpunkt överlappar inte. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.from < b.to && b.from < a.to;
}

export function contains(outer: Interval, inner: Interval): boolean {
  return outer.from <= inner.from && inner.to <= outer.to;
}

export function width(i: Interval): number {
  return i.to - i.from;
}

/** Ankarfönster enligt världsformatet: "anchor:<id>[+-N]" (lat matchning av id). */
export const ANCHOR_REF_RE = /^anchor:([a-z0-9_-]+?)([+-]\d+)?$/;

/** Versal på radens första tecken om det är en bokstav ("00:20 enligt min klocka" lämnas orört). */
export function capitalizeFirst(s: string): string {
  if (!/^\p{L}/u.test(s)) return s;
  return s.charAt(0).toLocaleUpperCase('sv') + s.slice(1);
}

export function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLocaleLowerCase('sv') + s.slice(1);
}
