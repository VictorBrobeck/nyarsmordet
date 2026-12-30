// Spelservern för Playwright när varje spelare har en egen browser context: en LocalTransport i minnet i
// testprocessen. Sidorna når den via window.nmBridge (context.exposeBinding) och får signaler som eventet
// 'nm-bridge' (src/net/bridge.ts). Samma regler som i appen (src/net/local-server.ts), bara en delad server.
import type { BrowserContext, Page } from '@playwright/test';
import type { BridgeEvent, BridgeReply } from '../src/net/bridge';
import { LocalTransport, memorySignals } from '../src/net/local';
import { memoryStore } from '../src/net/local-server';
import { GameError, type GameTransport, type Unsubscribe } from '../src/net/transport';

type Method = Exclude<keyof GameTransport, 'kind' | 'subscribe'>;

export class BridgeServer {
  private readonly transport: LocalTransport;
  /** Testet kan hålla igen den automatiska stängningen vid 0:00 för att fotografera det låsta läget. */
  holdVoteClose = false;

  /** `now`: serverns klocka, så att ett test kan spola fram till 0:00 (sidorna följer via serverNow). */
  constructor(now: () => number = Date.now) {
    this.transport = new LocalTransport(memoryStore(), memorySignals(), now);
  }
  private readonly subs = new Map<string, Unsubscribe>();
  private next = 0;

  async attach(context: BrowserContext): Promise<void> {
    await context.exposeBinding('nmBridge', async ({ page }, method: string, args: unknown[]): Promise<BridgeReply> => {
      try {
        return { ok: true, value: (await this.handle(page, method, args)) ?? null };
      } catch (e) {
        return e instanceof GameError
          ? { ok: false, code: e.code, message: e.message }
          : { ok: false, code: null, message: e instanceof Error ? e.message : String(e) };
      }
    });
  }

  close(): void {
    this.subs.forEach((off) => off());
    this.subs.clear();
  }

  private async handle(page: Page, method: string, args: unknown[]): Promise<unknown> {
    if (method === 'subscribe') {
      const id = `sub-${++this.next}`;
      const send = (e: BridgeEvent) =>
        page.isClosed()
          ? undefined
          : page.evaluate((d) => window.dispatchEvent(new CustomEvent('nm-bridge', { detail: d })), e).catch(() => undefined);
      const off = this.transport.subscribe(
        args[0] as Parameters<GameTransport['subscribe']>[0],
        (what) => void send({ sub: id, type: 'changed', what }),
        (ids) => void send({ sub: id, type: 'presence', ids }),
      );
      this.subs.set(id, off);
      page.once('close', () => this.unsubscribe(id));
      return id;
    }
    if (method === 'unsubscribe') return this.unsubscribe(args[0] as string);
    if (method === 'closeVoteIfDue' && this.holdVoteClose) return false;
    const fn = this.transport[method as Method] as ((...a: unknown[]) => Promise<unknown>) | undefined;
    if (typeof fn !== 'function') throw new Error(`Okänd metod: ${method}`);
    return fn.apply(this.transport, args);
  }

  private unsubscribe(id: string): void {
    this.subs.get(id)?.();
    this.subs.delete(id);
  }
}
