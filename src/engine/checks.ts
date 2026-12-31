// Kontroller före start (specens "Kontroll före start"). Används av generatorn för att slumpa om
// tills fallet håller, och av testerna för att verifiera kraven över många seeds.
import { overlaps, type Interval } from './core';
import { difficultyProfile, herringTarget } from './difficulty';
import { makeLineContext, parseLine, renderObservation, timeInterval, type LineContext, type ParsedLine } from './lines';
import { presentInRoom, solve, type SolverResult } from './solver';
import type { CaseSolution, ClueKind, EngineConfig, GeneratedCase, Observation } from './types';
import { propSticker, type Character, type WorldIndex } from './world';

export function contextFor(idx: WorldIndex, c: GeneratedCase): LineContext {
  return makeLineContext(idx, c.victimId, c.cast.map((m) => m.charId));
}

/** Antal oskyldiga utan alibi som krävs: 2–3 enligt specen, 1 när bara tre oskyldiga finns. */
export function noAlibiTarget(players: number): number {
  if (players <= 4) return 1;
  return players <= 9 ? 2 : 3;
}

export function honestIds(c: GeneratedCase): string[] {
  return c.cast.filter((m) => m.role === 'innocent').map((m) => m.charId);
}

export function solveVisible(c: GeneratedCase, lc: LineContext, cfg: EngineConfig, detained: readonly string[] = []): SolverResult {
  const lines = c.observations.filter((o) => !detained.includes(o.ownerId));
  return solve(lines, lc, { windowMax: cfg.windowMax });
}

export function isCorrect(res: SolverResult, s: CaseSolution): boolean {
  const o = res.outcome;
  return Boolean(
    res.solved &&
      o &&
      o.murdererId === s.murdererId &&
      o.murderRoom === s.murderRoom &&
      o.weaponId === s.weaponId &&
      o.window.from <= s.murderMinute &&
      s.murderMinute <= o.window.to,
  );
}

/** Vilken avgörande pusselbit en rad bär, bedömt ur radens innehåll och fallets lösning. */
export function clueOf(p: ParsedLine, s: CaseSolution): ClueKind | undefined {
  const M = s.murderMinute;
  switch (p.obs.type) {
    case 'lastSeen':
      return p.iv.to >= M - 25 ? 'lastSeen' : undefined;
    case 'sound':
      return 'sound';
    case 'foundDead':
      return 'foundDead';
    case 'objectMissing':
      return p.obs.objectId === s.weaponId ? 'weaponMissing' : undefined;
    default: {
      const near = { from: M - 20, to: M + 25 };
      if (p.obs.ownerId === s.murdererId) return undefined;
      const hit = p.claims.some((cl) => cl.who === s.murdererId && cl.rooms.includes(s.murderRoom) && overlaps(cl.iv, near));
      // Vagt signalement som (bland andra) passar mördaren och som faktiskt gäller hen.
      const vague =
        p.maybe !== undefined &&
        p.obs.person?.charId === s.murdererId &&
        p.maybe.cands.includes(s.murdererId) &&
        p.maybe.rooms.includes(s.murderRoom) &&
        overlaps(p.maybe.iv, near);
      return hit || vague ? 'murdererPresence' : undefined;
    }
  }
}

export function clueHolders(c: GeneratedCase, lc: LineContext): Record<ClueKind, string[]> {
  const out: Record<ClueKind, string[]> = { lastSeen: [], sound: [], foundDead: [], murdererPresence: [], weaponMissing: [] };
  for (const o of c.observations) {
    if (c.meta[o.id]?.isFalse) continue;
    const k = clueOf(parseLine(o, lc), c.solution);
    if (k && !out[k].includes(o.ownerId)) out[k].push(o.ownerId);
  }
  return out;
}

/** Vilka pusselbitar som ska finnas i just detta fall (ljud saknas vid tyst vapen eller dränkande ankare). */
export function expectedClues(idx: WorldIndex, c: GeneratedCase): ClueKind[] {
  const weapon = idx.weapons.get(c.solution.weaponId);
  const M = c.solution.murderMinute;
  const masked = idx.anchors.some((a) => a.masksSound && a.minute <= M && M <= a.minute + (a.durationMin ?? 0));
  const kinds: ClueKind[] = ['lastSeen', 'foundDead', 'murdererPresence', 'weaponMissing'];
  if (weapon && !weapon.silent && weapon.sound && !masked) kinds.push('sound');
  return kinds;
}

/** För varje falsk rad: ägarna till sanna rader (hos oskyldiga) som motsäger den. */
export function contradictions(c: GeneratedCase, lc: LineContext): { id: string; owners: string[] }[] {
  const honest = new Set(honestIds(c));
  const parsed = c.observations.map((o) => parseLine(o, lc));
  const truthful = parsed.filter((p) => !c.meta[p.obs.id]?.isFalse && honest.has(p.obs.ownerId));
  return parsed
    .filter((p) => c.meta[p.obs.id]?.isFalse)
    .map((f) => {
      const owners = new Set<string>();
      for (const t of truthful) {
        if (t.obs.ownerId === f.obs.ownerId) continue;
        if (f.claims.some((a) => t.claims.some((b) => a.who === b.who && a.who !== 'victim' && overlaps(a.iv, b.iv) && !a.rooms.some((r) => b.rooms.includes(r))))) {
          owners.add(t.obs.ownerId);
        }
      }
      return { id: f.obs.id, owners: [...owners] };
    });
}

/** Oskyldiga som ingen kvarvarande rad placerar någonstans under mordfönstret. */
export function innocentsWithoutAlibi(c: GeneratedCase, lc: LineContext, res: SolverResult): string[] {
  if (!res.outcome) return [];
  const window = res.outcome.window;
  const refuted = new Set(res.refuted);
  const kept = c.observations.filter((o) => !refuted.has(o.id)).map((o) => parseLine(o, lc));
  return honestIds(c).filter((id) => !kept.some((p) => p.claims.some((cl) => cl.who === id && overlaps(cl.iv, window))));
}

/** Personer i mordrummet eller ett intilliggande rum vid mordminuten (enligt simuleringen). */
export function nearMurderAtTime(idx: WorldIndex, c: GeneratedCase): string[] {
  const near = new Set([c.solution.murderRoom, ...(idx.adjacent.get(c.solution.murderRoom) ?? [])]);
  const M = c.solution.murderMinute;
  return c.cast.map((m) => m.charId).filter((id) => near.has(idx.roomIds[c.positions[id]?.[M] ?? -1] ?? ''));
}

/** Om gruppen lägger fönstret fel (förskjutet 15–45 min): vilka oskyldiga pekar raderna då mot? */
export function wrongOrderSuspects(c: GeneratedCase, lc: LineContext, res: SolverResult): string[] {
  if (!res.outcome) return [];
  const refuted = new Set(res.refuted);
  const kept = c.observations.filter((o) => !refuted.has(o.id)).map((o) => parseLine(o, lc));
  const honest = new Set(c.cast.filter((m) => m.role !== 'murderer').map((m) => m.charId));
  const w = res.outcome.window;
  const found = new Set<string>();
  for (let shift = 15; shift <= 45; shift += 5) {
    for (const dir of [-1, 1]) {
      const wrong: Interval = { from: w.from + dir * shift, to: w.to + dir * shift };
      for (const id of presentInRoom(kept, c.solution.murderRoom, wrong)) if (honest.has(id)) found.add(id);
    }
  }
  return [...found];
}

/** Vem en rad får ägaren att misstänka: nära offret, i eller intill mordrummet nära mordet, eller beter sig konstigt. */
export function suspiciousSubject(p: ParsedLine, idx: WorldIndex, s: CaseSolution): string | undefined {
  const subjectClaim = p.claims.find((cl) => cl.who !== p.obs.ownerId && cl.who !== 'victim');
  if (!subjectClaim) return undefined;
  const who = subjectClaim.who;
  if (p.obs.type === 'lastSeen' || p.obs.type === 'redHerring') return who;
  const mr = s.murderRoom;
  if (subjectClaim.rooms.includes(mr)) return who;
  const nearRooms = new Set([mr, ...(idx.adjacent.get(mr) ?? [])]);
  const M = s.murderMinute;
  if (subjectClaim.rooms.every((r) => nearRooms.has(r)) && overlaps(subjectClaim.iv, { from: M - 60, to: M + 30 })) return who;
  return undefined;
}

export function suspicionsFromLines(c: GeneratedCase, idx: WorldIndex, lc: LineContext): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const m of c.cast) out[m.charId] = [];
  for (const o of c.observations) {
    const s = suspiciousSubject(parseLine(o, lc), idx, c.solution);
    const list = out[o.ownerId] as string[];
    if (s && !list.includes(s)) list.push(s);
  }
  return out;
}

/** Varje avgörande pusselbit finns hos exakt så här många spelare (beslut 29 dec). */
export const CLUE_HOLDER_COUNT = 2;
/** Mordets nyckelögonblick för namnregeln: från M−45 till fyndet + 10 min. */
export const NAME_FREE_BEFORE = 45;
export const NAME_FREE_AFTER = 10;

/** Rader där personer bara får beskrivas med signalement. */
const DECISIVE: ReadonlySet<string> = new Set(['clue', 'false', 'witness', 'decoy', 'lure', 'alibi']);

/**
 * Regler för raderna: namn bara i sociala möten utanför mordets nyckelögonblick, inga dubbletter,
 * röda trådar finns, mörka ankare ger inga synintryck, rörelser är riktiga övergångar.
 */
export function lineRuleFailures(idx: WorldIndex, c: GeneratedCase, lc: LineContext): string[] {
  const f: string[] = [];
  const M = c.solution.murderMinute;
  const key = { from: M - NAME_FREE_BEFORE, to: c.discoveryMinute + NAME_FREE_AFTER };
  const texts = new Set<string>();
  for (const o of c.observations) {
    const meta = c.meta[o.id];
    const iv = timeInterval(o.time, idx);
    if (o.person?.via === 'name') {
      const t = idx.templates.get(o.templateId);
      if (!t?.social || DECISIVE.has(meta?.purpose ?? '') || overlaps(iv, key) || o.room === c.solution.murderRoom) f.push(`namn i ${o.id}`);
    }
    const text = renderObservation(o, lc, 'sv');
    if (texts.has(text)) f.push(`identisk text ${o.id}`);
    texts.add(text);
  }
  for (const m of c.cast) {
    const own = c.observations.filter((o) => o.ownerId === m.charId).map((o) => ({ o, iv: timeInterval(o.time, idx) }));
    for (let i = 0; i < own.length; i++) {
      for (let j = i + 1; j < own.length; j++) {
        const a = own[i] as (typeof own)[number];
        const b = own[j] as (typeof own)[number];
        if (a.o.type === b.o.type && a.o.person && b.o.person && a.o.person.charId === b.o.person.charId && a.o.room === b.o.room && overlaps(a.iv, b.iv)) {
          f.push(`dubblett ${a.o.id}/${b.o.id}`);
        }
      }
    }
  }
  const herrings = c.observations.filter((o) => o.type === 'redHerring').length;
  if (herrings < herringTarget(c.playerCount, difficultyProfile(c.difficulty))) f.push(`för få röda trådar (${herrings})`);
  return f;
}

export interface CheckReport {
  ok: boolean;
  failures: string[];
}

/** Antal iakttagelser per spelare: 5 vid alla spelarantal (Victor 30 dec, OPEN-QUESTIONS B10). */
export function observationsFor(cfg: EngineConfig, _players: number): number {
  return cfg.observationsPerPlayer;
}

/** Alla kontroller före start. Snabba kontroller först, lösarkörningar sist. */
export function checkCase(idx: WorldIndex, c: GeneratedCase, cfg: EngineConfig): CheckReport {
  const failures: string[] = [];
  const lc = contextFor(idx, c);
  const players = c.cast.map((m) => m.charId);

  for (const id of players) {
    const n = c.observations.filter((o) => o.ownerId === id).length;
    if (n !== observationsFor(cfg, players.length)) failures.push(`${id} har ${n} rader`);
  }
  const stickers = players.map((id) => propSticker(idx.characters.get(id) as Character));
  if (new Set(stickers).size !== stickers.length) failures.push('två karaktärer har samma prop-sticker');
  if ((c.solution.accompliceId !== undefined) !== (c.playerCount >= cfg.accompliceMinPlayers)) failures.push('medhjälpare fel');

  for (const f of contradictions(c, lc)) if (f.owners.length < cfg.falseLineWitnesses) failures.push(`falsk rad ${f.id} motsägs av ${f.owners.length}`);

  const holders = clueHolders(c, lc);
  for (const kind of expectedClues(idx, c)) {
    const n = holders[kind].length;
    if (n !== cfg.clueHolders) failures.push(`pusselbit ${kind} finns hos ${n}`);
  }
  failures.push(...lineRuleFailures(idx, c, lc));

  const M = c.solution.murderMinute;
  for (const o of c.observations) {
    const p = parseLine(o, lc);
    if (idx.phrases.get(o.time.phraseId)?.precision === 'exact' && overlaps(p.iv, { from: M - 40, to: M + 40 })) {
      failures.push(`exakt tid nära mordet i ${o.id}`);
    }
    if (p.sound && p.iv.to - p.iv.from < 10) failures.push(`ljudrad ${o.id} för exakt`);
  }

  if (nearMurderAtTime(idx, c).length < 3) failures.push('färre än 3 nära mordplatsen');

  const sus = suspicionsFromLines(c, idx, lc);
  for (const id of players) {
    const n = (sus[id] as string[]).length;
    if (n < 1 || n > 2) failures.push(`${id} misstänker ${n}`);
  }
  if (failures.length > 0) return { ok: false, failures };

  const full = solveVisible(c, lc, cfg);
  if (!isCorrect(full, c.solution)) return { ok: false, failures: [`lösaren: ${full.reason ?? 'fel svar'}`] };
  const falseIds = c.observations.filter((o) => c.meta[o.id]?.isFalse).map((o) => o.id);
  if (falseIds.some((id) => !full.refuted.includes(id))) failures.push('lösaren avslöjar inte alla lögner');

  if (innocentsWithoutAlibi(c, lc, full).length < noAlibiTarget(c.playerCount)) failures.push('för få oskyldiga utan alibi');
  if (wrongOrderSuspects(c, lc, full).length === 0) failures.push('fel ordning pekar inte mot någon annan');

  for (const id of cfg.requireDetainedSolvable ? players : []) {
    const res = solveVisible(c, lc, cfg, [id]);
    if (!isCorrect(res, c.solution)) {
      failures.push(`olösbart när ${id} är häktad: ${res.reason ?? 'fel svar'}`);
      break;
    }
  }
  return { ok: failures.length === 0, failures };
}

/** Synlig delmängd: varje spelare visar några av sina rader, de häktades rader räknas inte. */
export function sampleVisible(c: GeneratedCase, pick: (lines: Observation[]) => Observation[], detained: readonly string[]): Observation[] {
  const out: Observation[] = [];
  for (const m of c.cast) {
    if (detained.includes(m.charId)) continue;
    out.push(...pick(c.observations.filter((o) => o.ownerId === m.charId)));
  }
  return out;
}
