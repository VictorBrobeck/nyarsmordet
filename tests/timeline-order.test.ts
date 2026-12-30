// Tidslinjen sorterar sig själv efter tidsspann; kort med överlappande spann kan flyttas inom överlappet.
// Den delade vyn visar senaste raden per spelare (Victors testspel 1, P2.2 och P2.4).
import { describe, expect, it } from 'vitest';
import { latestPerPlayer, moveWithinOverlap, sortBySpan, spansOverlap } from '../src/app/game/timeline-order';
import type { TimelineEntry } from '../src/game/types';

const e = (id: string, from: number, to: number, playerId = id, round = 1): TimelineEntry => ({
  id,
  playerId,
  round,
  line: { room: 'r', from, to, text: { sv: id, en: id } },
});
const ids = (xs: readonly TimelineEntry[]) => xs.map((x) => x.id);

describe('spansOverlap', () => {
  it('delar minst en minut inuti', () => {
    expect(spansOverlap(e('a', 0, 10).line, e('b', 5, 15).line)).toBe(true);
    expect(spansOverlap(e('a', 0, 10).line, e('b', 10, 20).line)).toBe(false);
    expect(spansOverlap(e('a', 5, 5).line, e('b', 0, 10).line)).toBe(true);
    expect(spansOverlap(e('a', 5, 5).line, e('b', 5, 5).line)).toBe(true);
  });
});

describe('sortBySpan', () => {
  it('sorterar efter tid oavsett lagd ordning', () => {
    expect(ids(sortBySpan([e('c', 40, 50), e('a', 0, 10), e('b', 20, 30)]))).toEqual(['a', 'b', 'c']);
  });

  it('överlappande kort behåller gruppens ordning', () => {
    expect(ids(sortBySpan([e('b', 5, 15), e('a', 0, 10)]))).toEqual(['b', 'a']);
    expect(ids(sortBySpan([e('a', 0, 10), e('b', 5, 15)]))).toEqual(['a', 'b']);
  });

  it('ett kort som helt ligger före ett annat kommer alltid först', () => {
    // b överlappar både a och c, men a slutar innan c börjar.
    expect(ids(sortBySpan([e('c', 20, 30), e('b', 5, 25), e('a', 0, 10)]))).toEqual(['b', 'a', 'c']);
  });
});

describe('moveWithinOverlap', () => {
  const list = sortBySpan([e('a', 0, 10), e('b', 5, 15), e('c', 20, 30)]);

  it('flyttar upp inom överlappet', () => {
    expect(moveWithinOverlap(list, list, 'b', -1)).toEqual(['b', 'a', 'c']);
  });

  it('vägrar flytta förbi ett kort utan överlapp', () => {
    expect(moveWithinOverlap(list, list, 'c', -1)).toBeNull();
    expect(moveWithinOverlap(list, list, 'b', 1)).toBeNull();
    expect(moveWithinOverlap(list, list, 'a', -1)).toBeNull();
  });

  it('flyttningen överlever omsortering', () => {
    const next = moveWithinOverlap(list, list, 'b', -1) as string[];
    const byId = new Map(list.map((x) => [x.id, x]));
    expect(ids(sortBySpan(next.map((id) => byId.get(id) as TimelineEntry)))).toEqual(next);
  });

  it('i en delvy flyttas kortet före grannen i hela listan', () => {
    const full = sortBySpan([e('a', 0, 10), e('x', 2, 3), e('b', 5, 15)]);
    const visible = full.filter((x) => x.id !== 'x');
    expect(moveWithinOverlap(full, visible, 'b', -1)).toEqual(['b', 'a', 'x']);
  });
});

describe('latestPerPlayer', () => {
  it('bara senaste omgångens rad per spelare, i ursprunglig ordning', () => {
    const all = [e('p1r1', 0, 10, 'p1', 1), e('p2r1', 20, 30, 'p2', 1), e('p1r2', 40, 50, 'p1', 2)];
    expect(ids(latestPerPlayer(all))).toEqual(['p2r1', 'p1r2']);
  });
});
