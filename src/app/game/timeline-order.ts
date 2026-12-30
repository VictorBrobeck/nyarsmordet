// Tidslinjens ordning (Victors testspel 1): korten sorterar sig själva efter tidsspann. Ett kort som helt
// ligger före ett annat kommer alltid först; bland kort vars spann överlappar avgör gruppens ordning (serverns
// position), och de går att flytta upp/ned – men bara förbi ett kort de överlappar. Rena funktioner, testade i
// tests/timeline-order.test.ts.
import type { PublicLine, TimelineEntry } from '../../game/types';

type Span = Pick<PublicLine, 'from' | 'to'>;

/** Delar spannen någon tid? Ett klockslag (from = to) inuti eller på kanten av ett spann räknas. */
export function spansOverlap(a: Span, b: Span): boolean {
  if (a.from === a.to || b.from === b.to) return a.from <= b.to && b.from <= a.to;
  return a.from < b.to && b.from < a.to;
}

/** a måste ligga före b: de överlappar inte och a slutar innan (eller precis när) b börjar. */
function strictlyBefore(a: Span, b: Span): boolean {
  return !spansOverlap(a, b) && a.to <= b.from;
}

/**
 * Topologisk sortering: kanten a -> b när a ligger helt före b. Bland kort utan kvarvarande föregångare
 * väljs det som ligger först i indata (gruppens ordning). Är indata redan en giltig ordning ändras inget.
 */
export function sortBySpan(entries: readonly TimelineEntry[]): TimelineEntry[] {
  const rest = [...entries];
  const out: TimelineEntry[] = [];
  while (rest.length > 0) {
    const i = rest.findIndex((x) => !rest.some((y) => y !== x && strictlyBefore(y.line, x.line)));
    const [next] = rest.splice(Math.max(0, i), 1);
    out.push(next as TimelineEntry);
  }
  return out;
}

/**
 * Ny ordning (alla id:n) när kortet `id` flyttas ett steg i den synliga listan, eller null om grannen inte
 * överlappar. `full` är hela den sorterade listan; `visible` det som syns (t.ex. senaste raden per spelare).
 */
export function moveWithinOverlap(
  full: readonly TimelineEntry[],
  visible: readonly TimelineEntry[],
  id: string,
  delta: -1 | 1,
): string[] | null {
  const vi = visible.findIndex((x) => x.id === id);
  const me = visible[vi];
  const neighbour = visible[vi + delta];
  if (!me || !neighbour || !spansOverlap(me.line, neighbour.line)) return null;
  const order = full.map((x) => x.id).filter((x) => x !== id);
  const at = order.indexOf(neighbour.id);
  return [...order.slice(0, delta < 0 ? at : at + 1), id, ...order.slice(delta < 0 ? at : at + 1)];
}

/** Den delade vyn: varje spelares senast lagda rad (högsta omgången), i listans ordning. */
export function latestPerPlayer(entries: readonly TimelineEntry[]): TimelineEntry[] {
  const latest = new Map<string, TimelineEntry>();
  for (const x of entries) {
    const prev = latest.get(x.playerId);
    if (!prev || x.round >= prev.round) latest.set(x.playerId, x);
  }
  const keep = new Set([...latest.values()].map((x) => x.id));
  return entries.filter((x) => keep.has(x.id));
}
