import { selectHighlights } from '@rota/game-engine';
import type { GameAction, Session } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECENT_EVENTS } from '../src/rooms/room';
import { TestServer, inSync, startTable, until, type TestClient } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer().start();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

/** Um negócio fechado logo no começo e, depois dele, mais eventos do que uma reconexão traz. */
async function longGame(): Promise<{ code: string; first: TestClient; second: TestClient }> {
  const { code, seats } = await startTable(server, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  server.dice.next(3, 4);
  await first.act({ type: 'ROLL' });
  await first.act({ type: 'BUY' });
  const nothing = { cash: 0, propertyIds: [], cardIds: [] };
  const offer = (cash: number): GameAction => ({
    type: 'PROPOSE_TRADE',
    toId: second.playerId,
    offer: { ...nothing, propertyIds: ['rio-vermelho'] },
    request: { ...nothing, cash },
    acknowledgeMortgages: false,
  });
  await first.act(offer(200_000));
  await inSync(first, second);
  await second.act({ type: 'ACCEPT_TRADE', tradeId: second.game!.trades[0]!.id, acknowledgeMortgages: false });
  await inSync(first, second);
  for (let i = 0; i <= RECENT_EVENTS / 2; i++) {
    await second.act({ ...offer(10_000), toId: first.playerId } as GameAction);
    await second.act({ type: 'CANCEL_TRADE', tradeId: second.game!.trades[0]!.id });
  }
  await inSync(first, second);
  return { code, first, second };
}

describe('o que marcou a partida', () => {
  it('é igual para quem viu tudo e para quem atualizou a página perto do fim', async () => {
    const { code, first, second } = await longGame();
    const back = await server.client();
    const session = await back.resume(code, second.token);
    // Sem o servidor, esta tela não teria como saber do negócio: ele ficou fora do que a volta traz.
    expect(session.game!.recentEvents).toHaveLength(RECENT_EVENTS);
    expect(selectHighlights(session.game!.recentEvents)).toEqual([]);
    expect(session.game!.highlights).toBeNull();

    await first.act({ type: 'END_TURN' });
    await first.ok('room:leave');
    await until(() => back.game!.phase === 'GAME_OVER', 'fim da partida');
    expect(back.highlights!.map(({ type }) => type)).toEqual(['TRADE_ACCEPTED', 'PLAYER_ELIMINATED']);
    expect(back.highlights).toEqual(selectHighlights(server.savedEvents()));

    // Voltar depois do fim, ou depois de o servidor reiniciar, mostra a mesma lista.
    expect((await back.ok<Session>('game:sync')).game!.highlights).toEqual(back.highlights);
    const seen = back.highlights;
    await server.restart();
    const later = await server.client();
    await later.resume(code, second.token);
    expect(later.highlights).toEqual(seen);
  });

  it('chega na mesma mensagem da vitória, e some ao abrir uma nova partida', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [a, b, c] = [seats[0]!, seats[1]!, seats[2]!];
    expect(b.highlights).toBeNull();
    await a.ok('room:leave');
    await until(() => c.game!.players[a.playerId]!.status === 'ABANDONED');
    expect(c.highlights).toBeNull();
    let atVictory: unknown = 'não chegou';
    c.socket.on('game:update', ({ state, highlights }) => {
      if (state.phase === 'GAME_OVER') atVictory = highlights;
    });
    await b.ok('room:leave');
    await until(() => c.game!.phase === 'GAME_OVER');
    expect(atVictory).toEqual(selectHighlights(server.savedEvents()));
    await c.ok('room:rematch');
    expect((await c.ok<Session>('game:sync')).game).toBeNull();
  });

  it('se os eventos não puderem ser lidos, a vitória acontece mesmo assim', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [a, b] = [seats[0]!, seats[1]!];
    server.database.failNext('highlights');
    await a.ok('room:leave');
    await until(() => b.game!.phase === 'GAME_OVER');
    expect(b.highlights).toBeNull();
    expect(b.game!.result!.winnerId).toBe(b.playerId);
    expect(log.mock.calls.flat().join()).toContain('[destaques]');
  });
});
