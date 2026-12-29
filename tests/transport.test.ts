import { describe, expect, it } from 'vitest';
import { broadcastBus, LocalTransport, memoryBus, type Bus, type PrivateMessage, type PublicEvent } from '../src/net/transport';

const tick = () => new Promise((r) => setTimeout(r, 20));

describe.each<[string, () => Bus]>([
  ['minne', () => memoryBus()],
  ['BroadcastChannel', () => broadcastBus(`test-${Math.random()}`)],
])('LocalTransport via %s', (_name, makeBus) => {
  it('värden når alla, privata meddelanden bara mottagaren och handlingar bara värden', async () => {
    const shared = makeBus();
    const host = new LocalTransport(shared, 'p-host');
    const anna = new LocalTransport(shared, 'p-anna');
    const bo = new LocalTransport(shared, 'p-bo');

    const joined: string[] = [];
    const { code } = await host.createGame('Värd', 'sv');
    host.onJoin((p) => joined.push(p.name));
    const actions: string[] = [];
    host.onAction((a) => actions.push(a.type));

    await anna.joinGame(code, 'Anna', 'sv');
    await bo.joinGame(code, 'Bo', 'en');
    const annaPublic: PublicEvent[] = [];
    const annaPrivate: PrivateMessage[] = [];
    const boPrivate: PrivateMessage[] = [];
    anna.onPublic((e) => annaPublic.push(e));
    anna.onPrivate((m) => annaPrivate.push(m));
    bo.onPrivate((m) => boPrivate.push(m));
    await tick();

    await host.publish({ type: 'detained', playerId: null });
    await host.sendPrivate('p-anna', { type: 'role', payload: { secret: 'bara för Anna' } });
    await bo.sendAction({ type: 'vote', playerId: 'p-bo', choice: 'p-anna' });
    await tick();

    expect(joined).toEqual(['Anna', 'Bo']);
    expect(annaPublic).toHaveLength(1);
    expect(annaPrivate).toHaveLength(1);
    expect(boPrivate).toHaveLength(0);
    expect(actions).toEqual(['vote']);
    await Promise.all([host.leave(), anna.leave(), bo.leave()]);
  });

  it('blandar inte ihop olika spel', async () => {
    const shared = makeBus();
    const a = new LocalTransport(shared, 'a');
    const b = new LocalTransport(shared, 'b');
    await a.joinGame('KRAN', 'A', 'sv');
    await b.joinGame('MORD', 'B', 'sv');
    const seen: PublicEvent[] = [];
    b.onPublic((e) => seen.push(e));
    await a.publish({ type: 'tally', voted: 1, eligible: 4 });
    await tick();
    expect(seen).toHaveLength(0);
    await Promise.all([a.leave(), b.leave()]);
  });
});
