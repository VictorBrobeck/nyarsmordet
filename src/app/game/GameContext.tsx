// Spelets klienttillstånd. Servern äger sanningen: vid varje "ändrat"-signal hämtas tillståndet om via
// transporten. Lokalt hålls bara UI-val. Lösningen finns aldrig här förrän fasen är 'reveal'.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Lang, WorldIndex } from '../../engine/world';
import type { GameSnapshot, PublicPlayer, Reveal, RoleCard, Session } from '../../game/types';
import { useLang } from '../../i18n/lang';
import type { Strings } from '../../i18n/strings';
import { GameError, HEARTBEAT_MS, type GameTransport } from '../../net/transport';
import { forgetSession, isGameEnded } from './session';
import { worldIndex } from './world-cache';

/** Säkerhetsnät om en signal tappas. */
const REFRESH_MS = 8000;

export interface GameContextValue {
  t: Strings;
  lang: Lang;
  setLang: (l: Lang) => void;
  transport: GameTransport;
  session: Session;
  snap: GameSnapshot;
  idx: WorldIndex;
  me: PublicPlayer;
  isHost: boolean;
  role: RoleCard | null;
  selfies: Record<string, string>;
  online: ReadonlySet<string>;
  reveal: Reveal | null;
  busy: boolean;
  /** Senaste felet som klartext, visas i raden "Nu". */
  notice: string | null;
  clearNotice: () => void;
  /** Kör ett anrop, visar fel i klarspråk och hämtar om tillståndet efteråt. */
  act: (fn: () => Promise<void>) => Promise<boolean>;
  refresh: () => Promise<void>;
  /** Serverns klocka minus mobilens (ms); nedräkningar använder Date.now() + clockOffset. */
  clockOffset: number;
}

const Ctx = createContext<GameContextValue | null>(null);
/** Kontexten själv, för tester som renderar en skärmdel utan transport (tests/place-address.test.ts). */
export const GameContextForTests = Ctx;

export function useGame(): GameContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGame utanför GameProvider');
  return v;
}

export function errorText(t: Strings, e: unknown): string {
  return e instanceof GameError ? t.errors[e.code] : t.genericError;
}

interface Props {
  transport: GameTransport;
  session: Session;
  /** Visas medan första tillståndet hämtas, eller om spelet inte går att nå. */
  fallback: (message: string | null) => ReactNode;
  children: ReactNode;
}

export function GameProvider({ transport, session, fallback, children }: Props) {
  const { lang, t, setLang: setLocalLang } = useLang();
  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [idx, setIdx] = useState<WorldIndex | null>(null);
  const [role, setRole] = useState<RoleCard | null>(null);
  const [selfies, setSelfies] = useState<Record<string, string>>({});
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const phaseRef = useRef<string | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  // Svar på omhämtningar kan komma i fel ordning (många signaler samtidigt, t.ex. 12 röster): ett äldre svar
  // får aldrig skriva över ett nyare. Det var därför värdens räknare kunde fastna på "6 av 12".
  const askedRef = useRef(0);
  const appliedRef = useRef(0);
  // Avslutat/raderat spel eller ogiltig session: sluta fråga servern (Lekas L3: 400 i konsolen efter avslut).
  const stoppedRef = useRef(false);
  const pollRef = useRef<number | null>(null);
  const stopPolling = useCallback(() => {
    stoppedRef.current = true;
    if (pollRef.current !== null) window.clearInterval(pollRef.current);
    pollRef.current = null;
  }, []);

  const refresh = useCallback(async () => {
    if (stoppedRef.current) return;
    const ticket = ++askedRef.current;
    try {
      const sentAt = Date.now();
      const next = await transport.snapshot(session);
      if (ticket < appliedRef.current) return;
      appliedRef.current = ticket;
      if (typeof next.serverNow === 'number') {
        const offset = Math.round(next.serverNow - (sentAt + Date.now()) / 2);
        setClockOffset((prev) => (Math.abs(prev - offset) > 250 ? offset : prev));
      }
      setSnap(next);
      const phase = next.game.phase;
      if (phase !== phaseRef.current) {
        phaseRef.current = phase;
        if (phase !== 'lobby') setRole(await transport.myRole(session));
        if (phase === 'reveal') setReveal(await transport.reveal(session));
      }
      setFatal(null);
    } catch (e) {
      // Spelet borta (avslutat eller fel token) är permanent; nätfel är tillfälliga.
      if (isGameEnded(e, phaseRef.current)) {
        stopPolling();
        forgetSession(session.code);
        setFatal(t.ended);
      } else if (e instanceof GameError && (e.code === 'not-found' || e.code === 'forbidden')) {
        stopPolling();
        setFatal(errorText(t, e));
      } else setNotice(errorText(t, e));
    }
  }, [transport, session, t, stopPolling]);

  const refreshSelfies = useCallback(async () => {
    if (stoppedRef.current) return;
    try {
      setSelfies(await transport.selfies(session));
    } catch {
      // Selfies är dekor; nästa signal försöker igen.
    }
  }, [transport, session]);

  useEffect(() => {
    void refresh();
    void refreshSelfies();
    const off = transport.subscribe(
      session,
      (what) => void (what === 'selfies' ? refreshSelfies() : refresh()),
      (ids) => setOnline(new Set(ids)),
    );
    if (!stoppedRef.current) pollRef.current = window.setInterval(() => void refresh(), REFRESH_MS);
    // Hjärtslag till servern: en ansluten spelare kan inte tas över av någon som återansluter med samma namn (B21).
    const beat = () => {
      if (!stoppedRef.current) void transport.heartbeat(session).catch(() => undefined);
    };
    beat();
    const heart = window.setInterval(beat, HEARTBEAT_MS);
    return () => {
      window.clearInterval(heart);
      off();
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [transport, session, refresh, refreshSelfies]);

  const worldId = snap?.game.worldId;
  useEffect(() => {
    if (!worldId) return;
    let alive = true;
    worldIndex(worldId)
      .then((w) => alive && setIdx(w))
      .catch(() => alive && setFatal(t.genericError));
    return () => {
      alive = false;
    };
  }, [worldId, t]);

  const act = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      setNotice(null);
      try {
        await fn();
        await refresh();
        return true;
      } catch (e) {
        setNotice(errorText(t, e));
        await refresh();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [refresh, t],
  );

  const setLang = useCallback(
    (l: Lang) => {
      setLocalLang(l);
      void transport.setLang(session, l).catch(() => undefined);
    },
    [setLocalLang, transport, session],
  );

  const me = snap?.players.find((p) => p.id === session.playerId);
  const value = useMemo<GameContextValue | null>(
    () =>
      snap && idx && me
        ? {
            t,
            lang,
            setLang,
            transport,
            session,
            snap,
            idx,
            me,
            isHost: me.isHost && Boolean(session.hostToken),
            role,
            selfies,
            online,
            reveal,
            busy,
            notice,
            clearNotice: () => setNotice(null),
            act,
            refresh,
            clockOffset,
          }
        : null,
    [t, lang, setLang, transport, session, snap, idx, me, role, selfies, online, reveal, busy, notice, act, refresh, clockOffset],
  );

  if (fatal) return <>{fallback(fatal)}</>;
  if (!value) return <>{fallback(null)}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
