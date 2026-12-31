// LocalTransport: GameTransport utan nätverk. Servern (LocalServer) körs i varje flik mot en delad
// lagring; "ändrat"-signaler och presence går över en signalbuss.
//   - Tester: memoryStore + memorySignals (samma JS-kontext).
//   - Flera flikar på samma enhet: localStorage + BroadcastChannel (?transport=local).
import type { Lang } from '../engine/world';
import type { Ballot, CreateGameInput, GameSnapshot, RejoinTicket, Reveal, RoleCard, SeedPayload, Session } from '../game/types';
import { browserStore, LocalServer, memoryStore, type KeyValueStore } from './local-server';
import { worldCastPool } from './cast-pool';
import type { ChangeKind, GameTransport, Unsubscribe } from './transport';

export type Signal = { type: 'changed'; what: ChangeKind } | { type: 'here'; playerId: string } | { type: 'bye'; playerId: string };

export interface SignalBus {
  post(code: string, s: Signal): void;
  listen(code: string, cb: (s: Signal) => void): Unsubscribe;
}

export function memorySignals(): SignalBus {
  const subs = new Set<{ code: string; cb: (s: Signal) => void }>();
  return {
    post: (code, s) => queueMicrotask(() => subs.forEach((x) => x.code === code && x.cb(s))),
    listen: (code, cb) => {
      const x = { code, cb };
      subs.add(x);
      return () => subs.delete(x);
    },
  };
}

export function broadcastSignals(): SignalBus {
  return {
    post: (code, s) => {
      const ch = new BroadcastChannel(`nm-local-${code}`);
      ch.postMessage(s);
      ch.close();
      // BroadcastChannel levererar inte till den egna kanalen; lokala lyssnare får signalen via ett event.
      window.dispatchEvent(new CustomEvent(`nm-local-${code}`, { detail: s }));
    },
    listen: (code, cb) => {
      const ch = new BroadcastChannel(`nm-local-${code}`);
      ch.onmessage = (ev: MessageEvent<Signal>) => cb(ev.data);
      const onLocal = (ev: Event) => cb((ev as CustomEvent<Signal>).detail);
      window.addEventListener(`nm-local-${code}`, onLocal);
      return () => {
        ch.close();
        window.removeEventListener(`nm-local-${code}`, onLocal);
      };
    },
  };
}

const PRESENCE_EVERY_MS = 4000;
const PRESENCE_TTL_MS = 10000;

export class LocalTransport implements GameTransport {
  readonly kind = 'local' as const;
  private readonly server: LocalServer;

  constructor(
    store: KeyValueStore = memoryStore(),
    private readonly signals: SignalBus = memorySignals(),
    now: () => number = Date.now,
  ) {
    this.server = new LocalServer(store, now);
  }

  static forBrowser(): LocalTransport {
    return new LocalTransport(browserStore(), broadcastSignals());
  }

  async createGame(input: CreateGameInput): Promise<Session> {
    return this.server.createGame({ ...input, cast: input.cast ?? (await worldCastPool(input.worldId)) });
  }
  async joinGame(code: string, name: string, lang: Lang): Promise<Session> {
    return this.write(code.toUpperCase(), 'state', () => this.server.joinGame(code, name, lang));
  }
  async requestRejoin(code: string, name: string, lang: Lang): Promise<RejoinTicket> {
    return this.write(code.trim().toUpperCase(), 'state', () => this.server.requestRejoin(code, name, lang));
  }
  async rejoinStatus(ticket: RejoinTicket): Promise<'pending' | 'approved'> {
    return this.server.rejoinStatus(ticket);
  }
  async answerRejoin(s: Session, requestId: string, accept: boolean): Promise<void> {
    return this.write(s.code, 'state', () => this.server.answerRejoin(s, requestId, accept));
  }
  /** Utan signal: ett hjärtslag ändrar inget som någon annan behöver hämta om. */
  async heartbeat(s: Session): Promise<void> {
    return this.write(s.code, null, () => this.server.heartbeat(s));
  }
  async snapshot(s: Session): Promise<GameSnapshot> {
    return this.server.snapshot(s);
  }
  async myRole(s: Session): Promise<RoleCard | null> {
    return this.server.myRole(s);
  }
  async setLang(s: Session, lang: Lang): Promise<void> {
    return this.write(s.code, 'state', () => this.server.setLang(s, lang));
  }
  async setReady(s: Session, ready: boolean): Promise<void> {
    return this.write(s.code, 'state', () => this.server.setReady(s, ready));
  }
  async uploadSelfie(s: Session, dataUrl: string): Promise<void> {
    await this.write(s.code, 'selfies', () => this.server.uploadSelfie(s, dataUrl));
    this.signals.post(s.code, { type: 'changed', what: 'state' });
  }
  async selfies(s: Session): Promise<Record<string, string>> {
    return this.server.selfies(s);
  }
  async addLine(s: Session, lineId: string): Promise<void> {
    return this.write(s.code, 'state', () => this.server.addLine(s, lineId));
  }
  async undoLine(s: Session): Promise<void> {
    return this.write(s.code, 'state', () => this.server.undoLine(s));
  }
  async reorder(s: Session, entryIds: readonly string[]): Promise<void> {
    return this.write(s.code, 'state', () => this.server.reorder(s, entryIds));
  }
  async setWindow(s: Session, from: number, to: number): Promise<void> {
    return this.write(s.code, 'state', () => this.server.setWindow(s, from, to));
  }
  async vote(s: Session, ballot: Ballot): Promise<void> {
    return this.write(s.code, 'state', () => this.server.vote(s, ballot));
  }
  async closeVoteIfDue(s: Session): Promise<boolean> {
    return this.write(s.code, 'state', () => this.server.closeVoteIfDue(s));
  }
  async reveal(s: Session): Promise<Reveal> {
    return this.server.reveal(s);
  }
  async seedCase(s: Session, payload: SeedPayload): Promise<void> {
    return this.write(s.code, 'state', () => this.server.seedCase(s, payload));
  }
  async advance(s: Session): Promise<void> {
    return this.write(s.code, 'state', () => this.server.advance(s));
  }
  async closeVote(s: Session): Promise<void> {
    return this.write(s.code, 'state', () => this.server.closeVote(s));
  }
  async askDetention(s: Session, room: string, from: number, to: number): Promise<void> {
    return this.write(s.code, 'state', () => this.server.askDetention(s, room, from, to));
  }
  async setBots(s: Session, count: number): Promise<void> {
    return this.write(s.code, 'state', () => this.server.setBots(s, count));
  }
  async setPaused(s: Session, paused: boolean): Promise<void> {
    return this.write(s.code, 'state', () => this.server.setPaused(s, paused));
  }
  async endGame(s: Session): Promise<void> {
    return this.write(s.code, 'state', () => this.server.endGame(s));
  }

  subscribe(s: Session, onChange: (what: ChangeKind) => void, onPresence?: (ids: string[]) => void): Unsubscribe {
    const seen = new Map<string, number>([[s.playerId, Date.now()]]);
    const emit = () => {
      const now = Date.now();
      onPresence?.([...seen].filter(([, t]) => now - t < PRESENCE_TTL_MS).map(([id]) => id));
    };
    const off = this.signals.listen(s.code, (sig) => {
      if (sig.type === 'changed') onChange(sig.what);
      else if (sig.type === 'here') {
        const isNew = !seen.has(sig.playerId);
        seen.set(sig.playerId, Date.now());
        if (isNew) this.signals.post(s.code, { type: 'here', playerId: s.playerId });
        emit();
      } else {
        seen.delete(sig.playerId);
        emit();
      }
    });
    const beat = () => {
      seen.set(s.playerId, Date.now());
      this.signals.post(s.code, { type: 'here', playerId: s.playerId });
      emit();
    };
    beat();
    const timer = setInterval(beat, PRESENCE_EVERY_MS);
    return () => {
      clearInterval(timer);
      this.signals.post(s.code, { type: 'bye', playerId: s.playerId });
      off();
    };
  }

  /** Skrivningar serialiseras mellan flikar med Web Locks när det finns, och följs av en signal. */
  private async write<T>(code: string, what: ChangeKind | null, fn: () => T): Promise<T> {
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
    const result = locks ? await locks.request(`nm-local-${code}`, async () => fn()) : fn();
    if (what) this.signals.post(code, { type: 'changed', what });
    return result;
  }
}
