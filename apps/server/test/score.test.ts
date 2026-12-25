import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TestServer, inSync, startTable, until, type TestClient } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer().start();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

const wins = ({ room }: TestClient): Record<string, number> => Object.fromEntries(room!.players.map(({ id, wins: count }) => [id, count]));

/** Quem está na vez compra e hipoteca, o que custa patrimônio, e propõe o fim. O outro aceita, e vence. */
async function finish(clients: [TestClient, TestClient], beforeEnd?: () => void): Promise<TestClient> {
  const [loser, winner] = clients[0].game!.currentPlayerId === clients[0].playerId ? clients : [clients[1], clients[0]];
  server.dice.next(1, 2);
  await loser.act({ type: 'ROLL' });
  await loser.act({ type: 'BUY' });
  await loser.act({ type: 'MORTGAGE', propertyId: 'umarizal' });
  await loser.act({ type: 'PROPOSE_END' });
  await inSync(loser, winner);
  beforeEnd?.();
  await winner.ok('game:action', winner.command({ type: 'ANSWER_END', proposalId: winner.game!.ending!.id, agrees: true }));
  await until(() => clients.every(({ room, game }) => room!.status === 'FINISHED' && game!.phase === 'GAME_OVER'), 'o fim');
  expect(winner.game!.result!.winnerId).toBe(winner.playerId);
  return winner;
}

async function again(host: TestClient, guest: TestClient): Promise<void> {
  const last = host.game!.id;
  await host.ok('room:rematch');
  await guest.ok('player:update', { ready: true });
  await host.ok('game:start');
  await until(() => [host, guest].every(({ game }) => game !== null && game.id !== last), 'a revanche');
}

it('soma as vitórias de revanche em revanche, e reiniciar não as perde nem conta de novo', async () => {
  const { code, seats } = await startTable(server, ['Ana', 'Bia']);
  let clients = seats as [TestClient, TestClient];
  const expected: Record<string, number> = Object.fromEntries(clients.map(({ playerId }) => [playerId, 0]));
  expect(wins(clients[0])).toEqual(expected);

  for (let match = 1; match <= 3; match++) {
    const winner = await finish(clients);
    expected[winner.playerId]! += 1;
    for (const client of clients) expect(wins(client), `partida ${match}`).toEqual(expected);

    // Do banco, com a última partida ainda na tela.
    const tokens = clients.map(({ token }) => token);
    await server.restart();
    clients = [await server.client(), await server.client()];
    for (const [i, client] of clients.entries()) await client.resume(code, tokens[i]!);
    await until(() => clients.every(({ room }) => room!.players.every(({ connected }) => connected)), 'os dois de volta');
    expect(wins(clients[0]), `reinício depois da partida ${match}`).toEqual(expected);

    const host = clients.find(({ playerId, room }) => room!.hostId === playerId)!;
    await again(host, clients.find((client) => client !== host)!);
    expect(wins(clients[1]), `na revanche ${match}`).toEqual(expected);
  }
});

it('se a confirmação do fim se perde, a vitória conta uma vez só', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { seats } = await startTable(server, ['Ana', 'Bia']);
  const clients = seats as [TestClient, TestClient];
  const winner = await finish(clients, () => server.database.loseNextReply('saveTransition'));
  expect(wins(winner)[winner.playerId]).toBe(1);
  expect(Object.values(wins(clients[0])).reduce((a, b) => a + b)).toBe(1);
});
