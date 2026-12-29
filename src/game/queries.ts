// Frågan vid häktning: ett rum och ett tidsfönster. Fönstren är fasta steg runt världens mordfönster så att
// värden kan förberäkna alla tvingade kort innan fallet släpps ur minnet (docs/PLAN.md 4.4).
import type { WorldIndex } from '../engine/world';

export const QUERY_STEP = 15;
export const QUERY_LENGTHS: readonly number[] = [15, 30];
export const QUERY_MARGIN = 30;

export interface QueryWindow {
  from: number;
  to: number;
}

export function queryWindows(idx: WorldIndex): QueryWindow[] {
  const lo = Math.max(0, idx.murderWindow.from - QUERY_MARGIN);
  const hi = Math.min(idx.duration, idx.murderWindow.to + QUERY_MARGIN);
  const out: QueryWindow[] = [];
  for (const len of QUERY_LENGTHS) {
    for (let from = lo; from + len <= hi; from += QUERY_STEP) out.push({ from, to: from + len });
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to);
}

export function queryKey(room: string, w: QueryWindow): string {
  return `${room}|${w.from}|${w.to}`;
}
