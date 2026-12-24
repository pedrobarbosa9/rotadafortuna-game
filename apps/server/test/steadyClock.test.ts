import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyedRateLimiter, TokenBucket } from '../src/middleware/rateLimit';
import { TestServer, pause, startTable, until } from './harness';

const HOUR = 3_600_000;

describe('quando alguém acerta o relógio do computador que hospeda', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 20), toFake: ['Date', 'performance'] }));
  afterEach(() => void vi.useRealTimers());

  it.each([
    ['para trás', -HOUR],
    ['para a frente', HOUR],
  ])('%s, os limites de pedidos seguem como estavam', (_name, jump) => {
    const bucket = new TokenBucket(3, 1);
    const byAddress = new KeyedRateLimiter(3, 1);
    expect([bucket.take(), bucket.take(), byAddress.take('casa')]).toEqual([true, true, true]);
    vi.setSystemTime(Date.now() + jump);
    // Sobrava uma ficha: ela vale, e o salto não dá nem tira outras.
    expect([bucket.take(), bucket.take()]).toEqual([true, false]);
    vi.advanceTimersByTime(1_000);
    expect(bucket.take()).toBe(true);
    vi.advanceTimersByTime(3_000);
    byAddress.sweep();
    expect(bucket.isFull).toBe(true);
  });
});

describe('com a hora voltando no meio da partida', () => {
  let server: TestServer;
  const goBack = (): void => {
    const real = Date.now;
    vi.spyOn(Date, 'now').mockImplementation(() => real() - HOUR);
  };
  beforeEach(() => {
    server = new TestServer();
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await server.stop();
  });

  it('ninguém é barrado por pedidos demais', async () => {
    await server.start();
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    server.dice.next(4, 6);
    await seats[0]!.act({ type: 'ROLL' });
    goBack();
    for (let i = 0; i < 5; i++) await seats[0]!.ok('game:sync');
    await seats[0]!.act({ type: 'END_TURN' });
  });

  it('o bot joga quando a cena acaba, e não uma hora depois', async () => {
    server.botPace = 0.5;
    await server.start();
    const ana = await server.client();
    await ana.create('Ana');
    await ana.ok('room:add-bot');
    server.dice.next(4, 6, 4, 6);
    await ana.ok('game:start');
    await until(() => ana.game !== null, 'o início');
    if (ana.game!.currentPlayerId === ana.playerId) {
      await ana.act({ type: 'ROLL' });
      await ana.act({ type: 'END_TURN' });
    }
    goBack();
    // A conferência da hora, que refaz os prazos de todas as salas, acontece a cada segundo.
    await pause(1_200);
    await until(() => ana.events.some((event) => event.type === 'DICE_ROLLED' && event.playerId !== ana.playerId), 'a jogada do bot', 6_000);
  }, 15_000);
});
