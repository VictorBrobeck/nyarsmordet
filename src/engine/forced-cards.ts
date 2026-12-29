// Tvingade kort vid häktning. Gruppen frågar om ett rum och ett tidsfönster.
// - Oskyldig/medhjälpare med en sann rad (eller hemlighet) där: match, även om hemligheten avslöjas.
// - Annars: "inga iakttagelser" eller ett tvetydigt kort.
// - Mördaren: alltid ett tvetydigt kort för exakt det rum och fönster, byggt av SAMMA funktion och
//   SAMMA mallar som de oskyldigas tvetydiga kort, så att kortet inte går att skilja ut.
import { overlaps, type Interval, type Rng } from './core';
import { fillTemplate, objectName, parseLine, renderObservationBody, roomName, type LineContext } from './lines';
import type { EngineConfig, GeneratedCase } from './types';
import { resolveTimeRef, type ForcedCardKind, type ForcedCardTemplate, type Lang, type WorldIndex } from './world';

export interface ForcedQuery {
  room: string;
  window: Interval;
}

export interface ForcedCard {
  kind: ForcedCardKind;
  templateId: string;
  room: string;
  window: Interval;
  /** match: raden som visas. */
  lineId?: string;
  /** match: hemligheten tvingades fram. */
  secretOf?: string;
  params: { traitOf?: string; traitId?: string; objectId?: string; anchorId?: string; weaponId?: string };
}

const PLACEHOLDER = /\{(trait|object|anchor|sound)\}/g;

export function forcedCard(
  idx: WorldIndex,
  c: GeneratedCase,
  lc: LineContext,
  cfg: EngineConfig,
  playerId: string,
  q: ForcedQuery,
  usedTemplates: readonly string[],
  rng: Rng,
): ForcedCard {
  const role = c.cast.find((m) => m.charId === playerId)?.role;
  if (role === 'murderer') return ambiguousOrNone(idx, c, playerId, q, usedTemplates, rng);

  const ch = idx.characters.get(playerId);
  const s = ch?.secret;
  if (s?.room === q.room && s.window) {
    const sw = { from: resolveTimeRef(s.window.from, idx.clock, idx.anchors), to: resolveTimeRef(s.window.to, idx.clock, idx.anchors) };
    if (overlaps(sw, q.window) && wasThere(idx, c, playerId, q.room, sw)) {
      return { kind: 'match', templateId: pick(idx, 'match', usedTemplates, rng).id, room: q.room, window: q.window, secretOf: playerId, params: {} };
    }
  }
  let best: { id: string; overlap: number } | undefined;
  for (const o of c.observations) {
    if (o.ownerId !== playerId || c.meta[o.id]?.isFalse) continue;
    // Bara där vittnet faktiskt stod (inte rummet någon annan gick till eller kom ifrån).
    if (o.room !== q.room) continue;
    const iv = parseLine(o, lc).iv;
    const ov = Math.min(iv.to, q.window.to) - Math.max(iv.from, q.window.from);
    if (ov > 0 && (!best || ov > best.overlap)) best = { id: o.id, overlap: ov };
  }
  if (best) {
    return { kind: 'match', templateId: pick(idx, 'match', usedTemplates, rng).id, room: q.room, window: q.window, lineId: best.id, params: {} };
  }
  if (rng.chance(cfg.innocentAmbiguousRate)) return ambiguousOrNone(idx, c, playerId, q, usedTemplates, rng);
  return { kind: 'none', templateId: pick(idx, 'none', usedTemplates, rng).id, room: q.room, window: q.window, params: {} };
}

function wasThere(idx: WorldIndex, c: GeneratedCase, who: string, room: string, iv: Interval): boolean {
  const pos = c.positions[who] ?? [];
  const ri = idx.roomIds.indexOf(room);
  for (let t = Math.max(0, iv.from); t <= Math.min(iv.to, pos.length - 1); t++) if (pos[t] === ri) return true;
  return false;
}

function pick(idx: WorldIndex, kind: ForcedCardKind, used: readonly string[], rng: Rng): ForcedCardTemplate {
  const all = idx.forcedByKind.get(kind) ?? [];
  const fresh = all.filter((t) => !used.includes(t.id));
  return rng.pick(fresh.length > 0 ? fresh : all);
}

/** Gemensam för alla roller: ett sant men tvetydigt kort ur det som faktiskt fanns nära rummet. */
function ambiguousOrNone(
  idx: WorldIndex,
  c: GeneratedCase,
  playerId: string,
  q: ForcedQuery,
  used: readonly string[],
  rng: Rng,
): ForcedCard {
  const near = new Set([q.room, ...(idx.adjacent.get(q.room) ?? [])]);
  const nearIdx = new Set([...near].map((r) => idx.roomIds.indexOf(r)));
  const people = c.cast
    .map((m) => m.charId)
    .filter((id) => id !== playerId && (c.positions[id] ?? []).some((r, t) => t >= q.window.from && t <= q.window.to && nearIdx.has(r)));
  const objects = [...idx.world.props, ...idx.world.weapons.filter((w) => w.id !== c.solution.weaponId)].filter((o) =>
    (o.rooms ?? []).includes(q.room),
  );
  const anchors = idx.anchors.filter((a) => a.minute >= q.window.from - 10 && a.minute <= q.window.to + 10);
  const M = c.solution.murderMinute;
  const heard = idx.hearing.get(q.room)?.has(c.solution.murderRoom) && M >= q.window.from && M <= q.window.to;
  const weapon = idx.weapons.get(c.solution.weaponId);

  const fillable = (t: ForcedCardTemplate) => {
    const needs = new Set([...t.text.sv.matchAll(PLACEHOLDER)].map((m) => m[1]));
    if (needs.has('trait') && people.length === 0) return false;
    if (needs.has('object') && objects.length === 0) return false;
    if (needs.has('anchor') && anchors.length === 0) return false;
    if (needs.has('sound') && !(heard && weapon?.sound)) return false;
    return true;
  };
  const all = idx.forcedByKind.get('ambiguous') ?? [];
  const fresh = all.filter((t) => !used.includes(t.id) && fillable(t));
  if (fresh.length === 0) {
    return { kind: 'none', templateId: pick(idx, 'none', used, rng).id, room: q.room, window: q.window, params: {} };
  }
  const t = rng.pick(fresh);
  const params: ForcedCard['params'] = {};
  if (t.text.sv.includes('{trait}')) {
    const who = rng.pick(people);
    const traits = idx.characters.get(who)?.traits.filter((x) => x.phrase) ?? [];
    params.traitOf = who;
    params.traitId = rng.pick(traits).id;
  }
  if (t.text.sv.includes('{object}')) params.objectId = rng.pick(objects).id;
  if (t.text.sv.includes('{anchor}')) params.anchorId = rng.pick(anchors).id;
  if (t.text.sv.includes('{sound}')) params.weaponId = c.solution.weaponId;
  return { kind: 'ambiguous', templateId: t.id, room: q.room, window: q.window, params };
}

export function renderForcedCard(idx: WorldIndex, c: GeneratedCase, card: ForcedCard, lang: Lang): string {
  const t = idx.forced.get(card.templateId);
  if (!t) return '';
  let line: string | undefined;
  // Kortets prefix har redan rum och fönster: raden visas utan sin egen tid och sitt rum.
  if (card.secretOf) line = idx.characters.get(card.secretOf)?.secret.revealText[lang];
  else if (card.lineId) {
    const o = c.observations.find((x) => x.id === card.lineId);
    if (o) line = renderObservationBody(o, { idx, victimId: c.victimId }, lang);
  }
  const p = card.params;
  const trait = p.traitOf ? idx.characters.get(p.traitOf)?.traits.find((x) => x.id === p.traitId) : undefined;
  return fillTemplate(t.text[lang], {
    room: roomName(idx, card.room, lang),
    window: `${idx.clock.toClock(card.window.from)}–${idx.clock.toClock(card.window.to)}`,
    line,
    trait: trait?.phrase?.[lang],
    object: p.objectId ? objectName(idx, p.objectId, lang) : undefined,
    anchor: idx.anchors.find((a) => a.id === p.anchorId)?.label[lang],
    sound: p.weaponId ? idx.weapons.get(p.weaponId)?.sound?.[lang] : undefined,
  });
}
