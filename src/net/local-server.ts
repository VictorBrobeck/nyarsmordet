// Spelservern i TypeScript: samma RPC:er och regler som supabase/migrations/*_init.sql, över en enkel
// nyckel-värde-lagring. Används av LocalTransport (tester, flera flikar på samma enhet).
// Detta är INTE en säkerhetsgräns: allt ligger i samma webbläsare. Semantiken är däremot densamma, så att
// skärmarna beter sig likadant mot båda transporterna.
import type { Lang } from '../engine/world';
import { afterVote, eligibleVoters, isBallotAllowed, nextPhase, nextRound, resolveVote, voteKind } from '../game/rules';
import { queryKey } from '../game/queries';
import {
  ADDRESS_MAX,
  DEFAULT_DURATIONS,
  PLACE_MAX,
  ROUNDS,
  type Ballot,
  type CastSlot,
  type CreateGameInput,
  type Detention,
  type ForcedCardTable,
  type GameSnapshot,
  type Phase,
  type PhaseDurations,
  type PublicGame,
  type RejoinTicket,
  type Reveal,
  type RoleCard,
  type SeedPayload,
  type Session,
  type TimelineEntry,
  type VoteResult,
} from '../game/types';
import { randomId } from '../game/seed';
import {
  CODE_RE,
  cleanName,
  cleanOptionalText,
  CONNECTED_MS,
  GameError,
  humanIds,
  MAX_TOTAL_PLAYERS,
  nameKey,
  randomCode,
  REJOIN_TTL_MS,
  SELFIE_MAX_CHARS,
  validCastPool,
  validName,
} from './transport';

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(prefix: string): string[];
}

export function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    get: (k) => m.get(k) ?? null,
    set: (k, v) => void m.set(k, v),
    remove: (k) => void m.delete(k),
    keys: (p) => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}

export function browserStore(storage: Storage = localStorage): KeyValueStore {
  return {
    get: (k) => storage.getItem(k),
    set: (k, v) => storage.setItem(k, v),
    remove: (k) => storage.removeItem(k),
    keys: (p) => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => !!k && k.startsWith(p)),
  };
}

interface ServerPlayer {
  id: string;
  token: string;
  name: string;
  lang: Lang;
  isHost: boolean;
  charId: string | null;
  sticker: string | null;
  ready: boolean;
  /** Senaste hjärtslaget (ms); saknas i spel sparade före B21. */
  lastSeen?: number;
  /** Bot som värden lagt till (samma som players.is_bot). */
  isBot?: boolean;
}

/** Väntande återanslutning: de nya tokens gäller först när den godkänts (samma som rejoin_requests). */
interface ServerRejoin {
  id: string;
  playerId: string;
  token: string;
  hostToken: string | null;
  lang: Lang;
  createdAt: number;
}

interface ServerEntry extends TimelineEntry {
  lineId: string;
}

interface ServerBallot {
  round: number;
  voter: string;
  ballot: Ballot;
}

interface ServerDetention extends Detention {
  templateId: string | null;
}

interface ServerGame {
  id: string;
  code: string;
  worldId: string;
  hostToken: string;
  phase: Phase;
  round: number;
  maxRounds: number;
  plannedPlayers: number;
  durations: PhaseDurations;
  phaseStartedAt: number | null;
  startedAt: number | null;
  detainedId: string | null;
  victimId: string | null;
  window: { from: number; to: number } | null;
  lastResult: VoteResult | null;
  outcome: 'group' | 'murderer' | null;
  convictedId: string | null;
  players: ServerPlayer[];
  timeline: ServerEntry[];
  ballots: ServerBallot[];
  detentions: ServerDetention[];
  murdererId: string | null;
  falseLineIds: string[];
  reveal: Omit<Reveal, 'falseEntryIds'> | null;
  pausedAt?: number | null;
  rejoins?: ServerRejoin[];
  /** Punkt 5: värdens platsnamn och adress (null = världens namn / ingen adress). */
  place?: string | null;
  address?: string | null;
  /** Punkt 8: karaktärerna servern delar ut, en per kännetecken. */
  castPool?: CastSlot[];
}

const PREFIX = 'nm.local.';
const gameKey = (code: string) => `${PREFIX}${code}.game`;
const secretKey = (code: string, pid: string) => `${PREFIX}${code}.secret.${pid}`;
const selfieKey = (code: string, pid: string) => `${PREFIX}${code}.selfie.${pid}`;

export class LocalServer {
  constructor(
    private readonly store: KeyValueStore,
    private readonly now: () => number = Date.now,
  ) {}

  createGame(input: CreateGameInput): Session {
    if (!validName(input.name)) throw new GameError('bad-name');
    if (!Number.isInteger(input.plannedPlayers) || input.plannedPlayers < 4 || input.plannedPlayers > 16) throw new GameError('invalid');
    // Samma kontroller som nm_create_game (20261231100000_final_vote.sql).
    const place = cleanOptionalText(input.place, PLACE_MAX);
    const address = cleanOptionalText(input.address, ADDRESS_MAX);
    const castPool = input.cast ?? [];
    if (!validCastPool(castPool, input.plannedPlayers)) throw new GameError('invalid');
    let code = randomCode();
    for (let i = 0; this.store.get(gameKey(code)) && i < 50; i++) code = randomCode();
    const host: ServerPlayer = { ...this.newPlayer(input.name, input.lang, true), ...dealCharacter(castPool, []) };
    const game: ServerGame = {
      id: randomId(8),
      code,
      worldId: input.worldId,
      hostToken: randomId(),
      phase: 'lobby',
      round: 0,
      maxRounds: ROUNDS,
      plannedPlayers: input.plannedPlayers,
      durations: { ...DEFAULT_DURATIONS, ...input.durations },
      phaseStartedAt: null,
      startedAt: null,
      detainedId: null,
      victimId: null,
      window: null,
      lastResult: null,
      outcome: null,
      convictedId: null,
      players: [host],
      timeline: [],
      ballots: [],
      detentions: [],
      murdererId: null,
      falseLineIds: [],
      reveal: null,
      pausedAt: null,
      rejoins: [],
      place,
      address,
      castPool: castPool.map((c) => ({ charId: c.charId, sticker: c.sticker })),
    };
    this.save(game);
    return { gameId: game.id, code, playerId: host.id, playerToken: host.token, hostToken: game.hostToken };
  }

  joinGame(code: string, name: string, lang: Lang): Session {
    const c = code.trim().toUpperCase();
    if (!CODE_RE.test(c)) throw new GameError('bad-code');
    if (!validName(name)) throw new GameError('bad-name');
    const g = this.load(c);
    if (g.phase !== 'lobby') throw new GameError('started');
    if (g.players.some((p) => nameKey(p.name) === nameKey(name))) throw new GameError('name-taken');
    // Botar räknas inte mot de planerade gästerna, men spelet blir aldrig större än MAX_TOTAL_PLAYERS.
    if (humanIds(g.players).length >= g.plannedPlayers || g.players.length >= MAX_TOTAL_PLAYERS) throw new GameError('full');
    // Punkt 8: servern delar ut karaktären (och därmed kännetecknet) på måfå, unikt per spel.
    const dealt = dealCharacter(g.castPool ?? [], g.players);
    if (!dealt.charId) throw new GameError('full');
    const p = { ...this.newPlayer(name, lang, false), ...dealt };
    this.save({ ...g, players: [...g.players, p] });
    return { gameId: g.id, code: c, playerId: p.id, playerToken: p.token };
  }

  /** Samma regler som nm_request_rejoin: bara en frånkopplad spelare, och tokens gäller först efter godkännande. */
  requestRejoin(code: string, name: string, lang: Lang): RejoinTicket {
    const c = code.trim().toUpperCase();
    if (!CODE_RE.test(c)) throw new GameError('bad-code');
    if (!validName(name)) throw new GameError('bad-name');
    const g = this.load(c);
    const p = g.players.find((x) => !x.isBot && nameKey(x.name) === nameKey(name));
    if (!p) throw new GameError('no-player');
    if (this.isConnected(p)) throw new GameError('connected');
    const r: ServerRejoin = {
      id: randomId(8),
      playerId: p.id,
      token: randomId(),
      hostToken: p.isHost ? randomId() : null,
      lang: lang === 'en' ? 'en' : 'sv',
      createdAt: this.now(),
    };
    this.save({ ...g, rejoins: [...this.liveRejoins(g).filter((x) => x.playerId !== p.id), r] });
    return { requestId: r.id, gameId: g.id, code: c, playerId: p.id, playerToken: r.token, ...(r.hostToken ? { hostToken: r.hostToken } : {}) };
  }

  rejoinStatus(t: RejoinTicket): 'pending' | 'approved' {
    const g = this.load(t.code);
    if (g.players.some((p) => p.id === t.playerId && p.token === t.playerToken)) return 'approved';
    if (this.liveRejoins(g).some((r) => r.id === t.requestId && r.token === t.playerToken)) return 'pending';
    throw new GameError('forbidden');
  }

  /** Värden släpper in en gäst; en annan spelare släpper in värden. Aldrig en ansluten spelare. */
  answerRejoin(s: Session, requestId: string, accept: boolean): void {
    this.mutate(s, (g, me) => {
      const r = this.liveRejoins(g).find((x) => x.id === requestId);
      if (!r) throw new GameError('not-found');
      const target = g.players.find((p) => p.id === r.playerId);
      if (!target || target.id === me.id || (target.isHost ? false : !me.isHost)) throw new GameError('forbidden');
      const rejoins = (g.rejoins ?? []).filter((x) => x.id !== r.id);
      if (!accept) return { ...g, rejoins };
      if (this.isConnected(target)) throw new GameError('connected');
      return {
        ...g,
        hostToken: r.hostToken ?? g.hostToken,
        players: g.players.map((p) => (p.id === target.id ? { ...p, token: r.token, lang: r.lang, lastSeen: this.now() } : p)),
        rejoins,
      };
    });
  }

  heartbeat(s: Session): void {
    this.mutate(s, (g, me) => ({ ...g, players: g.players.map((p) => (p.id === me.id ? { ...p, lastSeen: this.now() } : p)) }));
  }

  /** Samma som nm_host_set_paused: fasens start (och totalklockan) flyttas fram med den pausade tiden. */
  setPaused(s: Session, paused: boolean): void {
    this.mutateHost(s, (g) => {
      if (g.phase === 'lobby' || g.phase === 'reveal') throw new GameError('bad-phase');
      if (paused) return g.pausedAt ? g : { ...g, pausedAt: this.now() };
      return this.resumed(g);
    });
  }

  snapshot(s: Session): GameSnapshot {
    const g = this.load(s.code);
    const me = this.player(g, s);
    return {
      rejoins: this.liveRejoins(g).map((r) => ({ id: r.id, playerId: r.playerId })),
      game: publicGame(g),
      players: g.players.map((p) => ({
        id: p.id,
        name: p.name,
        lang: p.lang,
        isHost: p.isHost,
        charId: p.charId,
        sticker: p.sticker,
        ready: p.ready,
        hasSelfie: this.store.get(selfieKey(g.code, p.id)) !== null,
        isBot: Boolean(p.isBot),
      })),
      timeline: g.timeline.map(({ lineId: _l, ...e }) => e),
      vote: g.phase === 'vote' ? this.voteStatus(g, me.id) : null,
      serverNow: this.now(),
    };
  }

  myRole(s: Session): RoleCard | null {
    const g = this.load(s.code);
    const me = this.player(g, s);
    return this.secret(g.code, me.id)?.role ?? null;
  }

  setLang(s: Session, lang: Lang): void {
    this.mutate(s, (g, me) => ({ ...g, players: g.players.map((p) => (p.id === me.id ? { ...p, lang } : p)) }));
  }

  setReady(s: Session, ready: boolean): void {
    this.mutate(s, (g, me) => ({ ...g, players: g.players.map((p) => (p.id === me.id ? { ...p, ready } : p)) }));
  }

  uploadSelfie(s: Session, dataUrl: string): void {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(dataUrl) || dataUrl.length > SELFIE_MAX_CHARS) throw new GameError('invalid');
    const g = this.load(s.code);
    const me = this.player(g, s);
    if (g.phase === 'reveal') throw new GameError('bad-phase');
    this.store.set(selfieKey(g.code, me.id), dataUrl);
  }

  selfies(s: Session): Record<string, string> {
    const g = this.load(s.code);
    this.player(g, s);
    const out: Record<string, string> = {};
    for (const p of g.players) {
      const v = this.store.get(selfieKey(g.code, p.id));
      if (v) out[p.id] = v;
    }
    return out;
  }

  addLine(s: Session, lineId: string): void {
    this.mutate(s, (g, me) => {
      if (g.phase !== 'play' && g.phase !== 'discuss') throw new GameError('bad-phase');
      if (g.detainedId === me.id) throw new GameError('forbidden');
      if (g.timeline.some((e) => e.playerId === me.id && e.round === g.round)) throw new GameError('invalid');
      const line = this.secret(g.code, me.id)?.role.lines.find((l) => l.id === lineId);
      if (!line) throw new GameError('invalid');
      const { id: _id, isFalse: _f, ...pub } = line;
      const entry: ServerEntry = { id: randomId(8), playerId: me.id, round: g.round, line: pub, lineId };
      return { ...g, timeline: [...g.timeline, entry] };
    });
  }

  undoLine(s: Session): void {
    this.mutate(s, (g, me) => {
      if (g.phase !== 'play' && g.phase !== 'discuss') throw new GameError('bad-phase');
      return { ...g, timeline: g.timeline.filter((e) => !(e.playerId === me.id && e.round === g.round)) };
    });
  }

  reorder(s: Session, entryIds: readonly string[]): void {
    this.mutate(s, (g) => {
      const ids = new Set(g.timeline.map((e) => e.id));
      if (entryIds.length !== ids.size || !entryIds.every((id) => ids.has(id)) || new Set(entryIds).size !== ids.size) {
        throw new GameError('invalid');
      }
      const byId = new Map(g.timeline.map((e) => [e.id, e]));
      return { ...g, timeline: entryIds.map((id) => byId.get(id) as ServerEntry) };
    });
  }

  setWindow(s: Session, from: number, to: number): void {
    this.mutate(s, (g) => {
      if (g.phase === 'lobby' || g.phase === 'reveal') throw new GameError('bad-phase');
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to - from > 24 * 60) throw new GameError('invalid');
      return { ...g, window: { from, to } };
    });
  }

  vote(s: Session, ballot: Ballot): void {
    this.mutate(s, (g, me) => {
      if (g.phase !== 'vote') throw new GameError('bad-phase');
      if (g.pausedAt) throw new GameError('paused');
      if (this.now() >= voteDeadline(g)) throw new GameError('vote-closed');
      const ids = g.players.map((p) => p.id);
      if (!eligibleVoters(humanIds(g.players), g.detainedId).includes(me.id)) throw new GameError('forbidden');
      const kind = voteKind(g.round, g.maxRounds);
      const clean: Ballot = ballot.target === undefined ? { action: ballot.action } : { action: ballot.action, target: ballot.target };
      if (!isBallotAllowed(kind, clean, ids, g.detainedId)) throw new GameError('invalid');
      const rest = g.ballots.filter((b) => !(b.round === g.round && b.voter === me.id));
      return { ...g, ballots: [...rest, { round: g.round, voter: me.id, ballot: clean }] };
    });
  }

  reveal(s: Session): Reveal {
    const g = this.load(s.code);
    this.player(g, s);
    if (g.phase !== 'reveal' || !g.reveal) throw new GameError('bad-phase');
    const falseIds = new Set(g.falseLineIds);
    return { ...g.reveal, falseEntryIds: g.timeline.filter((e) => falseIds.has(e.lineId)).map((e) => e.id) };
  }

  seedCase(s: Session, payload: SeedPayload): void {
    this.mutateHost(s, (g) => {
      if (g.phase !== 'lobby') throw new GameError('bad-phase');
      if (g.players.length < 4) throw new GameError('invalid');
      const ids = new Set(g.players.map((p) => p.id));
      const assigned = new Set(payload.assignments.map((a) => a.playerId));
      if (assigned.size !== ids.size || ![...ids].every((id) => assigned.has(id))) throw new GameError('invalid');
      // Karaktären servern delat ut får inte ändras (samma som nm_host_seed).
      const dealt = new Map(g.players.map((p) => [p.id, p]));
      for (const a of payload.assignments) {
        const p = dealt.get(a.playerId);
        if (!p || (p.charId !== null && p.charId !== a.charId) || (p.sticker !== null && p.sticker !== a.sticker)) throw new GameError('invalid');
      }
      if (new Set(payload.assignments.map((a) => a.sticker)).size !== payload.assignments.length) throw new GameError('invalid');
      for (const sec of payload.secrets) {
        this.store.set(secretKey(g.code, sec.playerId), JSON.stringify({ role: sec.role, forced: sec.forced }));
      }
      const by = new Map(payload.assignments.map((a) => [a.playerId, a]));
      const t = this.now();
      return {
        ...g,
        players: g.players.map((p) => ({ ...p, charId: by.get(p.id)?.charId ?? null, sticker: by.get(p.id)?.sticker ?? null, ready: Boolean(p.isBot) })),
        victimId: payload.victimId,
        murdererId: payload.murdererId,
        falseLineIds: [...payload.falseLineIds],
        reveal: payload.reveal,
        phase: 'intro',
        phaseStartedAt: t,
        startedAt: t,
      };
    });
  }

  advance(s: Session): void {
    this.mutateHost(s, (g) => {
      const next = nextPhase(g.phase, g.round, g.maxRounds);
      if (!next) throw new GameError('bad-phase');
      const round = nextRound(g.phase, g.round, g.maxRounds);
      return this.withBotLines({ ...this.resumed(g), phase: next, round, phaseStartedAt: this.now() });
    });
  }

  closeVote(s: Session): void {
    this.mutateHost(s, (g) => {
      if (g.phase !== 'vote' || !g.murdererId) throw new GameError('bad-phase');
      return this.atReveal(this.closedVote(this.resumed(g), g.murdererId));
    });
  }

  /** Vilken spelare som helst: stänger röstningen om tiden är ute (samma som nm_close_vote_if_due). */
  closeVoteIfDue(s: Session): boolean {
    let closed = false;
    this.mutate(s, (g) => {
      if (g.phase !== 'vote' || !g.murdererId || g.pausedAt || this.now() < voteDeadline(g)) return g;
      closed = true;
      return this.atReveal(this.closedVote(g, g.murdererId));
    });
    return closed;
  }

  /** Spelet är slut: selfies raderas på servern (B23, samma som triggern nm_selfies_gone_at_reveal). */
  private atReveal(g: ServerGame): ServerGame {
    if (g.phase === 'reveal') for (const p of g.players) this.store.remove(selfieKey(g.code, p.id));
    return g;
  }

  /** Räknar och tillämpar röstningen (samma som nm_private.close_vote). */
  private closedVote(g: ServerGame, murdererId: string): ServerGame {
    const kind = voteKind(g.round, g.maxRounds);
    const eligible = eligibleVoters(humanIds(g.players), g.detainedId);
    const ballots = g.ballots.filter((b) => b.round === g.round && eligible.includes(b.voter)).map((b) => b.ballot);
    const result = resolveVote(kind, ballots, eligible.length);
    const next = afterVote(result, { round: g.round, maxRounds: g.maxRounds, detainedId: g.detainedId, murdererId });
    const detention: ServerDetention[] =
      next.phase === 'detention' && next.detainedId
        ? [...g.detentions, { round: g.round, playerId: next.detainedId, question: null, card: null, templateId: null }]
        : g.detentions;
    // Röster sparas inte efter räkningen: bara resultatet.
    return this.withBotLines({
      ...g,
      ballots: g.ballots.filter((b) => b.round !== g.round),
      lastResult: result,
      phase: next.phase,
      round: next.round,
      detainedId: next.detainedId,
      convictedId: next.convictedId,
      outcome: next.outcome,
      detentions: detention,
      phaseStartedAt: this.now(),
    });
  }

  askDetention(s: Session, room: string, from: number, to: number): void {
    this.mutateHost(s, (g) => {
      const current = g.detentions[g.detentions.length - 1];
      if (g.phase !== 'detention' || !current || current.round !== g.round || current.question) throw new GameError('bad-phase');
      const forced = this.secret(g.code, current.playerId)?.forced;
      const candidates = forced?.[queryKey(room, { from, to })];
      if (!candidates || candidates.length === 0) throw new GameError('invalid');
      const shown = g.detentions.filter((d) => d.playerId === current.playerId && d.templateId).map((d) => d.templateId);
      const pick = candidates.find((c) => !shown.includes(c.t)) ?? candidates[0];
      const updated: ServerDetention = { ...current, question: { room, from, to }, card: pick?.text ?? null, templateId: pick?.t ?? null };
      return { ...g, detentions: [...g.detentions.slice(0, -1), updated] };
    });
  }

  /** Samma som nm_host_set_bots: lägger till botar med var sin utdelad karaktär, eller tar bort de senaste. */
  setBots(s: Session, count: number): void {
    this.mutateHost(s, (g) => {
      if (g.phase !== 'lobby') throw new GameError('bad-phase');
      const humans = g.players.filter((p) => !p.isBot);
      if (!Number.isInteger(count) || count < 0 || humans.length + count > MAX_TOTAL_PLAYERS) throw new GameError('invalid');
      const kept = new Set(g.players.filter((p) => p.isBot).slice(0, count).map((p) => p.id));
      let players = g.players.filter((p) => !p.isBot || kept.has(p.id));
      while (players.length - humans.length < count) {
        const dealt = dealCharacter(g.castPool ?? [], players);
        if (!dealt.charId) throw new GameError('full');
        players = [...players, { ...this.newPlayer(botName(players), 'sv', false), ...dealt, isBot: true, ready: true }];
      }
      return { ...g, players };
    });
  }

  endGame(s: Session): void {
    const g = this.load(s.code);
    if (g.hostToken !== s.hostToken) throw new GameError('forbidden');
    for (const k of this.store.keys(`${PREFIX}${g.code}.`)) this.store.remove(k);
  }

  // --- intern ------------------------------------------------------------

  /**
   * När en omgång börjar lägger varje bot som inte sitter häktad en slumpad rad som inte redan ligger ute
   * (samma som nm_private.place_bot_lines). I ordning skulle alla botar lägga likadana rader samtidigt.
   */
  private withBotLines(g: ServerGame): ServerGame {
    if (g.phase !== 'play') return g;
    const added: ServerEntry[] = [];
    for (const p of g.players) {
      if (!p.isBot || p.id === g.detainedId || g.timeline.some((e) => e.playerId === p.id && e.round === g.round)) continue;
      const used = new Set(g.timeline.filter((e) => e.playerId === p.id).map((e) => e.lineId));
      const unused = this.secret(g.code, p.id)?.role.lines.filter((l) => !used.has(l.id)) ?? [];
      const line = unused[Math.floor(Math.random() * unused.length)];
      if (!line) continue;
      const { id, isFalse: _f, ...pub } = line;
      added.push({ id: randomId(8), playerId: p.id, round: g.round, line: pub, lineId: id });
    }
    return added.length > 0 ? { ...g, timeline: [...g.timeline, ...added] } : g;
  }

  private newPlayer(name: string, lang: Lang, isHost: boolean): ServerPlayer {
    return { id: randomId(8), token: randomId(), name: cleanName(name), lang: lang === 'en' ? 'en' : 'sv', isHost, charId: null, sticker: null, ready: false, lastSeen: this.now() };
  }

  private isConnected(p: ServerPlayer): boolean {
    return this.now() - (p.lastSeen ?? 0) < CONNECTED_MS;
  }

  private liveRejoins(g: ServerGame): ServerRejoin[] {
    return (g.rejoins ?? []).filter((r) => this.now() - r.createdAt < REJOIN_TTL_MS);
  }

  /** Avslutar en paus: allt som räknar tid flyttas fram lika mycket som pausen varade. */
  private resumed(g: ServerGame): ServerGame {
    if (!g.pausedAt) return g;
    const d = this.now() - g.pausedAt;
    return {
      ...g,
      pausedAt: null,
      phaseStartedAt: g.phaseStartedAt === null ? null : g.phaseStartedAt + d,
      startedAt: g.startedAt === null ? null : g.startedAt + d,
    };
  }

  private load(code: string): ServerGame {
    const raw = this.store.get(gameKey(code));
    if (!raw) throw new GameError('not-found');
    return JSON.parse(raw) as ServerGame;
  }

  private save(g: ServerGame): void {
    this.store.set(gameKey(g.code), JSON.stringify(g));
  }

  private secret(code: string, pid: string): { role: RoleCard; forced: ForcedCardTable } | null {
    const raw = this.store.get(secretKey(code, pid));
    return raw ? (JSON.parse(raw) as { role: RoleCard; forced: ForcedCardTable }) : null;
  }

  private player(g: ServerGame, s: Session): ServerPlayer {
    const p = g.players.find((x) => x.id === s.playerId && x.token === s.playerToken);
    if (!p) throw new GameError('forbidden');
    return p;
  }

  private mutate(s: Session, fn: (g: ServerGame, me: ServerPlayer) => ServerGame): void {
    const g = this.load(s.code);
    this.save(fn(g, this.player(g, s)));
  }

  private mutateHost(s: Session, fn: (g: ServerGame) => ServerGame): void {
    const g = this.load(s.code);
    if (!s.hostToken || g.hostToken !== s.hostToken) throw new GameError('forbidden');
    this.save(fn(g));
  }

  private voteStatus(g: ServerGame, me: string): GameSnapshot['vote'] {
    const eligible = eligibleVoters(humanIds(g.players), g.detainedId);
    const ballots = g.ballots.filter((b) => b.round === g.round && eligible.includes(b.voter));
    return {
      round: g.round,
      kind: voteKind(g.round, g.maxRounds),
      voted: ballots.length,
      eligible: eligible.length,
      mine: ballots.find((b) => b.voter === me)?.ballot ?? null,
    };
  }
}

/** Röstfasens slut (ms); efter det låser servern rösterna. */
function voteDeadline(g: ServerGame): number {
  return (g.phaseStartedAt ?? 0) + g.durations.vote * 1000;
}

function publicGame(g: ServerGame): PublicGame {
  const d = g.detentions[g.detentions.length - 1];
  return {
    id: g.id,
    code: g.code,
    worldId: g.worldId,
    phase: g.phase,
    round: g.round,
    maxRounds: g.maxRounds,
    plannedPlayers: g.plannedPlayers,
    durations: g.durations,
    phaseStartedAt: g.phaseStartedAt,
    startedAt: g.startedAt,
    detainedId: g.detainedId,
    victimId: g.victimId,
    window: g.window,
    lastResult: g.lastResult,
    detention: d ? { round: d.round, playerId: d.playerId, question: d.question, card: d.card } : null,
    outcome: g.phase === 'reveal' ? g.outcome : null,
    convictedId: g.phase === 'reveal' ? g.convictedId : null,
    pausedAt: g.pausedAt ?? null,
    place: g.place ?? null,
    address: g.address ?? null,
  };
}

/** "Bot 1", "Bot 2" …: det minsta numret som inte redan används i spelet. */
function botName(players: readonly { name: string }[]): string {
  const taken = new Set(players.map((p) => nameKey(p.name)));
  let n = 1;
  while (taken.has(`bot ${n}`)) n++;
  return `Bot ${n}`;
}

/** Punkt 8: en ledig karaktär på måfå, vars kännetecken ingen annan i spelet har (samma som nm_private.deal). */
function dealCharacter(pool: readonly CastSlot[], players: readonly { charId: string | null; sticker: string | null }[]): { charId: string | null; sticker: string | null } {
  const used = new Set(players.map((p) => p.sticker));
  const free = pool.filter((c) => !used.has(c.sticker));
  const pick = free[Math.floor(Math.random() * free.length)];
  return pick ? { charId: pick.charId, sticker: pick.sticker } : { charId: null, sticker: null };
}
