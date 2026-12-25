import Database from 'better-sqlite3';
import { playReplay } from '@rota/game-engine';
import { replaySchema, type Replay } from '@rota/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { TestServer, inSync, settingsWith, startTable, until } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer().start();
});
afterEach(() => server.stop());

/** Meta de CR$ 750 mil, a que se chega com o prêmio da casa 6 e a venda de uma partida curta. */
const SMALL = settingsWith({ startingCash: 500_000, salary: 400_000, goalPercent: 150, maxPlayers: 2 });

it('a meta escolhida na sala vale na partida, sobrevive a um reinício, encerra e vai para o replay', async () => {
  const { code, seats } = await startTable(server, ['Ana', 'Bia'], SMALL);
  let [first, second] = [seats[0]!, seats[1]!];
  expect(first.game!.worthGoal).toBe(750_000);

  // Casa 6, a Restituição: 80 mil. Nas voltas seguintes, o salário de 400 mil leva à meta.
  const walk = async (client: typeof first, dice: [number, number]): Promise<void> => {
    server.dice.next(...dice);
    await client.act({ type: 'ROLL' });
    if (client.game!.phase === 'WAITING_FOR_PURCHASE_DECISION') await client.act({ type: 'DECLINE_PURCHASE' });
    // Uma carta pode mandar para a detenção, e aí a vez já passou.
    if (client.game!.phase === 'PROPERTY_MANAGEMENT' && client.game!.currentPlayerId === client.playerId) await client.act({ type: 'END_TURN' });
    await inSync(first, second);
  };
  await walk(first, [2, 4]);
  await walk(second, [2, 4]);

  const tokens = [first.token, second.token];
  await server.restart();
  [first, second] = [await server.client(), await server.client()];
  await first.resume(code, tokens[0]!);
  await second.resume(code, tokens[1]!);
  expect(first.game!.worthGoal).toBe(750_000);

  for (let turn = 0; turn < 40 && first.game!.phase !== 'GAME_OVER'; turn++) {
    const actor = first.game!.currentPlayerId === first.playerId ? first : second;
    // Só quem começou anda depressa: a outra pessoa não chega ao Início antes.
    if (actor.game!.phase === 'JAIL_DECISION') await actor.act({ type: 'PAY_BAIL' });
    await walk(actor, actor === first ? [5, 6] : [1, 2]);
  }
  await until(() => first.room!.status === 'FINISHED', 'o fim');
  // Quase sempre quem anda depressa, mas uma carta pode mudar isso.
  expect(first.game!.result).toMatchObject({ winnerId: first.game!.currentPlayerId, reason: 'GOAL' });
  expect(first.game!.result!.standings[0]!.netWorth).toBeGreaterThanOrEqual(750_000);
  expect(server.audit()).toEqual([]);
  expect(server.replayProblems()).toEqual([]);
  const replay = replaySchema.parse(await second.ok('game:replay'));
  expect(replay.start.worthGoal).toBe(750_000);
  expect([...playReplay(replay)].at(-1)!.state.result!.reason).toBe('GOAL');
});

it('uma partida gravada antes de haver meta ainda pode ser revista', async () => {
  const { seats } = await startTable(server, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await first.act({ type: 'PROPOSE_END' });
  await inSync(first, second);
  await second.ok('game:action', second.command({ type: 'ANSWER_END', proposalId: second.game!.ending!.id, agrees: true }));
  await until(() => first.room!.status === 'FINISHED', 'o fim');

  const db = new Database(server.databaseFile);
  const { payload } = db.prepare('SELECT payload FROM GameStep WHERE version = 1').get() as { payload: string };
  const { worthGoal, ...old } = JSON.parse(payload) as Record<string, unknown>;
  expect(worthGoal).toBeNull();
  db.prepare('UPDATE GameStep SET payload = ? WHERE version = 1').run(JSON.stringify(old));
  db.close();

  const replay = (await first.ok('game:replay')) as Replay;
  expect(replay.start.worthGoal).toBeNull();
  expect([...playReplay(replay)].at(-1)!.state).toMatchObject({ worthGoal: null, phase: 'GAME_OVER' });
});
