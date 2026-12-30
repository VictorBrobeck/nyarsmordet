// BridgeTransport: alla anrop går till en server utanför sidan via window.nmBridge, och signaler kommer
// tillbaka som eventet 'nm-bridge'. Används av Playwright (?transport=bridge), där varje spelare har en egen
// browser context och därför varken delar localStorage eller BroadcastChannel; servern är då en
// LocalTransport i testprocessen (e2e/bridge-server.ts). Samma regler, bara en annan väg dit.
import type { Lang } from '../engine/world';
import type { Ballot, CreateGameInput, GameSnapshot, RejoinTicket, Reveal, RoleCard, SeedPayload, Session } from '../game/types';
import { GameError, type ChangeKind, type GameErrorCode, type GameTransport, type Unsubscribe } from './transport';

export type BridgeReply = { ok: true; value: unknown } | { ok: false; code: GameErrorCode | null; message: string };
export type BridgeEvent = { sub: string; type: 'changed'; what: ChangeKind } | { sub: string; type: 'presence'; ids: string[] };

type BridgeFn = (method: string, args: unknown[]) => Promise<BridgeReply>;

declare global {
  interface Window {
    nmBridge?: BridgeFn;
  }
}

export const BRIDGE_EVENT = 'nm-bridge';

export class BridgeTransport implements GameTransport {
  readonly kind = 'local' as const;

  private async call<T>(method: string, ...args: unknown[]): Promise<T> {
    const bridge = window.nmBridge;
    if (!bridge) throw new GameError('network', 'Ingen brygga');
    const r = await bridge(method, args);
    if (!r.ok) throw r.code ? new GameError(r.code, r.message) : new Error(r.message);
    return r.value as T;
  }

  createGame(input: CreateGameInput): Promise<Session> {
    return this.call('createGame', input);
  }
  joinGame(code: string, name: string, lang: Lang): Promise<Session> {
    return this.call('joinGame', code, name, lang);
  }
  requestRejoin(code: string, name: string, lang: Lang): Promise<RejoinTicket> {
    return this.call('requestRejoin', code, name, lang);
  }
  rejoinStatus(ticket: RejoinTicket): Promise<'pending' | 'approved'> {
    return this.call('rejoinStatus', ticket);
  }
  answerRejoin(s: Session, requestId: string, accept: boolean): Promise<void> {
    return this.call('answerRejoin', s, requestId, accept);
  }
  heartbeat(s: Session): Promise<void> {
    return this.call('heartbeat', s);
  }
  snapshot(s: Session): Promise<GameSnapshot> {
    return this.call('snapshot', s);
  }
  myRole(s: Session): Promise<RoleCard | null> {
    return this.call('myRole', s);
  }
  setLang(s: Session, lang: Lang): Promise<void> {
    return this.call('setLang', s, lang);
  }
  setReady(s: Session, ready: boolean): Promise<void> {
    return this.call('setReady', s, ready);
  }
  pickSticker(s: Session, sticker: string | null): Promise<void> {
    return this.call('pickSticker', s, sticker);
  }
  uploadSelfie(s: Session, dataUrl: string): Promise<void> {
    return this.call('uploadSelfie', s, dataUrl);
  }
  selfies(s: Session): Promise<Record<string, string>> {
    return this.call('selfies', s);
  }
  addLine(s: Session, lineId: string): Promise<void> {
    return this.call('addLine', s, lineId);
  }
  undoLine(s: Session): Promise<void> {
    return this.call('undoLine', s);
  }
  reorder(s: Session, entryIds: readonly string[]): Promise<void> {
    return this.call('reorder', s, entryIds);
  }
  setWindow(s: Session, from: number, to: number): Promise<void> {
    return this.call('setWindow', s, from, to);
  }
  vote(s: Session, ballot: Ballot): Promise<void> {
    return this.call('vote', s, ballot);
  }
  closeVoteIfDue(s: Session): Promise<boolean> {
    return this.call('closeVoteIfDue', s);
  }
  reveal(s: Session): Promise<Reveal> {
    return this.call('reveal', s);
  }
  seedCase(s: Session, payload: SeedPayload): Promise<void> {
    return this.call('seedCase', s, payload);
  }
  advance(s: Session): Promise<void> {
    return this.call('advance', s);
  }
  closeVote(s: Session): Promise<void> {
    return this.call('closeVote', s);
  }
  askDetention(s: Session, room: string, from: number, to: number): Promise<void> {
    return this.call('askDetention', s, room, from, to);
  }
  setPaused(s: Session, paused: boolean): Promise<void> {
    return this.call('setPaused', s, paused);
  }
  endGame(s: Session): Promise<void> {
    return this.call('endGame', s);
  }

  subscribe(s: Session, onChange: (what: ChangeKind) => void, onPresence?: (playerIds: string[]) => void): Unsubscribe {
    let sub: string | null = null;
    let closed = false;
    const onEvent = (ev: Event) => {
      const e = (ev as CustomEvent<BridgeEvent>).detail;
      if (e.sub !== sub) return;
      if (e.type === 'changed') onChange(e.what);
      else onPresence?.(e.ids);
    };
    window.addEventListener(BRIDGE_EVENT, onEvent);
    void this.call<string>('subscribe', s).then((id) => {
      sub = id;
      if (closed) void this.call('unsubscribe', id);
    });
    return () => {
      closed = true;
      window.removeEventListener(BRIDGE_EVENT, onEvent);
      if (sub) void this.call('unsubscribe', sub);
    };
  }
}
