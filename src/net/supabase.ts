// SupabaseTransport: RPC:er i supabase/migrations/*_init.sql + Realtime Broadcast (kanal per spelkod) för
// "ändrat"-signaler och presence. Klienten använder ENDAST projektets URL och publicerbara nyckel; all
// åtkomst sker via RPC:er som kräver spelarens eller värdens token. Ingen tabell läses direkt.
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Lang } from '../engine/world';
import type { Ballot, CreateGameInput, GameSnapshot, RejoinTicket, Reveal, RoleCard, SeedPayload, Session } from '../game/types';
import { DEFAULT_DURATIONS } from '../game/types';
import { GameError, type ChangeKind, type GameErrorCode, type GameTransport, type Unsubscribe } from './transport';
import { worldCastPool } from './cast-pool';

const KNOWN: readonly GameErrorCode[] = ['bad-code', 'bad-name', 'full', 'started', 'forbidden', 'bad-phase', 'invalid', 'not-found', 'name-taken', 'vote-closed', 'connected', 'no-player', 'paused'];
/** Säkerhetsnät om en broadcast tappas: hämta om tillståndet ändå med jämna mellanrum. */
const POLL_MS = 15000;

function toError(e: { message?: string } | null): GameError {
  const m = e?.message?.match(/nm:([a-z-]+)/);
  const code = m && (KNOWN as readonly string[]).includes(m[1] as string) ? (m[1] as GameErrorCode) : 'network';
  return new GameError(code, code === 'network' ? 'Nätverksfel' : code);
}

export class SupabaseTransport implements GameTransport {
  readonly kind = 'supabase' as const;
  private readonly db: SupabaseClient;
  private readonly channels = new Map<string, RealtimeChannel>();

  constructor(url: string, publishableKey: string) {
    this.db = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  private async call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    let res;
    try {
      res = await this.db.rpc(fn, args);
    } catch {
      throw new GameError('network');
    }
    if (res.error) throw toError(res.error);
    return res.data as T;
  }

  /** Mutation + signal till alla i spelet. */
  private async write(s: Session, fn: string, args: Record<string, unknown>, what: ChangeKind = 'state'): Promise<void> {
    await this.call<unknown>(fn, args);
    await this.signal(s.code, what);
  }

  private async signal(code: string, what: ChangeKind): Promise<void> {
    const ch = this.channels.get(code);
    if (ch) {
      await ch.send({ type: 'broadcast', event: 'changed', payload: { what } });
      return;
    }
    // Tillfällig kanal bara för HTTP-sändningen. realtime-js återanvänder en kanal med samma topic, så den
    // måste bort direkt; annars får subscribe() den (utan presence-nyckel) och gästen syns som frånkopplad.
    const tmp = this.db.channel(`nm:${code}`);
    await tmp.httpSend('changed', { what }).catch(() => undefined);
    this.dropStale(code);
  }

  /** Tar bort kanaler för spelkoden som inte är vår prenumeration (utan att röra socketen). */
  private dropStale(code: string): void {
    const mine = this.channels.get(code);
    const topic = `realtime:nm:${code}`;
    const rt = this.db.realtime;
    rt.channels = rt.channels.filter((c) => c.topic !== topic || c === mine);
  }

  /** För test: kanalerna klienten känner till för en spelkod. */
  channelsFor(code: string): RealtimeChannel[] {
    return this.db.realtime.getChannels().filter((c) => c.topic === `realtime:nm:${code}`);
  }

  async createGame(i: CreateGameInput): Promise<Session> {
    return this.call<Session>('nm_create_game', {
      p_name: i.name,
      p_lang: i.lang,
      p_planned: i.plannedPlayers,
      p_world: i.worldId,
      p_durations: { ...DEFAULT_DURATIONS, ...i.durations },
      p_place: i.place ?? '',
      p_address: i.address ?? '',
      p_cast: i.cast ?? (await worldCastPool(i.worldId)),
    });
  }
  async joinGame(code: string, name: string, lang: Lang): Promise<Session> {
    const s = await this.call<Session>('nm_join_game', { p_code: code, p_name: name, p_lang: lang });
    await this.signal(s.code, 'state');
    return s;
  }
  async requestRejoin(code: string, name: string, lang: Lang): Promise<RejoinTicket> {
    const t = await this.call<RejoinTicket>('nm_request_rejoin', { p_code: code, p_name: name, p_lang: lang });
    await this.signal(t.code, 'state');
    return t;
  }
  rejoinStatus(t: RejoinTicket): Promise<'pending' | 'approved'> {
    return this.call<'pending' | 'approved'>('nm_rejoin_status', { p_token: t.playerToken });
  }
  answerRejoin(s: Session, requestId: string, accept: boolean): Promise<void> {
    return this.write(s, 'nm_answer_rejoin', { p_token: s.playerToken, p_request: requestId, p_accept: accept });
  }
  /** Utan signal: ett hjärtslag ändrar inget som någon annan behöver hämta om. */
  heartbeat(s: Session): Promise<void> {
    return this.call<void>('nm_heartbeat', { p_token: s.playerToken });
  }
  snapshot(s: Session): Promise<GameSnapshot> {
    return this.call<GameSnapshot>('nm_get_state', { p_token: s.playerToken });
  }
  myRole(s: Session): Promise<RoleCard | null> {
    return this.call<RoleCard | null>('nm_get_role', { p_token: s.playerToken });
  }
  setLang(s: Session, lang: Lang): Promise<void> {
    return this.write(s, 'nm_set_lang', { p_token: s.playerToken, p_lang: lang });
  }
  setReady(s: Session, ready: boolean): Promise<void> {
    return this.write(s, 'nm_set_ready', { p_token: s.playerToken, p_ready: ready });
  }
  async uploadSelfie(s: Session, dataUrl: string): Promise<void> {
    await this.write(s, 'nm_upload_selfie', { p_token: s.playerToken, p_data: dataUrl }, 'selfies');
    await this.signal(s.code, 'state');
  }
  selfies(s: Session): Promise<Record<string, string>> {
    return this.call<Record<string, string>>('nm_get_selfies', { p_token: s.playerToken });
  }
  addLine(s: Session, lineId: string): Promise<void> {
    return this.write(s, 'nm_add_line', { p_token: s.playerToken, p_line_id: lineId });
  }
  undoLine(s: Session): Promise<void> {
    return this.write(s, 'nm_undo_line', { p_token: s.playerToken });
  }
  reorder(s: Session, entryIds: readonly string[]): Promise<void> {
    return this.write(s, 'nm_reorder', { p_token: s.playerToken, p_entry_ids: entryIds });
  }
  setWindow(s: Session, from: number, to: number): Promise<void> {
    return this.write(s, 'nm_set_window', { p_token: s.playerToken, p_from: from, p_to: to });
  }
  vote(s: Session, ballot: Ballot): Promise<void> {
    return this.write(s, 'nm_vote', { p_token: s.playerToken, p_ballot: ballot });
  }
  async closeVoteIfDue(s: Session): Promise<boolean> {
    const closed = await this.call<boolean>('nm_close_vote_if_due', { p_token: s.playerToken });
    if (closed) await this.signal(s.code, 'state');
    return closed;
  }
  reveal(s: Session): Promise<Reveal> {
    return this.call<Reveal>('nm_reveal', { p_token: s.playerToken });
  }

  async seedCase(s: Session, p: SeedPayload): Promise<void> {
    const host = this.hostToken(s);
    // Roller en spelare i taget (cirka 75 kB var), sedan fallet; först då går spelet till intro.
    for (const sec of p.secrets) {
      await this.call('nm_host_upload_role', { p_host_token: host, p_player: sec.playerId, p_role: sec.role, p_forced: sec.forced });
    }
    const { secrets: _s, ...rest } = p;
    await this.write(s, 'nm_host_seed', { p_host_token: host, p_payload: rest });
  }
  advance(s: Session): Promise<void> {
    return this.write(s, 'nm_host_advance', { p_host_token: this.hostToken(s) });
  }
  closeVote(s: Session): Promise<void> {
    return this.write(s, 'nm_host_close_vote', { p_host_token: this.hostToken(s) });
  }
  askDetention(s: Session, room: string, from: number, to: number): Promise<void> {
    return this.write(s, 'nm_host_ask_detention', { p_host_token: this.hostToken(s), p_room: room, p_from: from, p_to: to });
  }
  setBots(s: Session, count: number): Promise<void> {
    return this.write(s, 'nm_host_set_bots', { p_host_token: this.hostToken(s), p_count: count });
  }
  setPaused(s: Session, paused: boolean): Promise<void> {
    return this.write(s, 'nm_host_set_paused', { p_host_token: this.hostToken(s), p_paused: paused });
  }
  endGame(s: Session): Promise<void> {
    return this.write(s, 'nm_host_end_game', { p_host_token: this.hostToken(s) });
  }

  subscribe(s: Session, onChange: (what: ChangeKind) => void, onPresence?: (ids: string[]) => void): Unsubscribe {
    this.dropStale(s.code);
    const ch = this.db.channel(`nm:${s.code}`, { config: { broadcast: { self: false }, presence: { key: s.playerId } } });
    ch.on('broadcast', { event: 'changed' }, (msg) => {
      const what = (msg.payload as { what?: ChangeKind } | undefined)?.what;
      onChange(what === 'selfies' ? 'selfies' : 'state');
    });
    ch.on('presence', { event: 'sync' }, () => onPresence?.(Object.keys(ch.presenceState())));
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void ch.track({ at: Date.now() });
        onChange('state');
      }
    });
    this.channels.set(s.code, ch);
    const poll = setInterval(() => onChange('state'), POLL_MS);
    return () => {
      clearInterval(poll);
      this.channels.delete(s.code);
      void this.db.removeChannel(ch);
    };
  }

  private hostToken(s: Session): string {
    if (!s.hostToken) throw new GameError('forbidden');
    return s.hostToken;
  }
}
