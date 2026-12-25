import { toPublicState } from '@rota/game-engine';
import { chooseRandomMove, seededRng } from '@rota/game-engine/testing';
import type { GameAction, GameState, TableRules } from '@rota/shared';
import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';
import { TestServer, inSync, pause, settingsWith, startTable, until, type TestClient } from './harness';

let server: TestServer;
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

const ROUNDS = 260;

/**
 * Seis pessoas agindo sem esperar umas pelas outras, com cliques repetidos, comandos inválidos,
 * quedas no meio das jogadas, banco lento, gravações que falham e o servidor reiniciando.
 * No fim, todos veem o mesmo estado, e ele bate com o banco e com a soma dos eventos.
 */
it.each<[string, Partial<TableRules>, number]>([
  ['Clássica', {}, 11],
  ['com leilão', { auctionOnDecline: true }, 12],
  ['três casas e leilão curto', { auctionOnDecline: true, auctionSeconds: 15, housesPerHotel: 3 }, 13],
])('%s: a mesa sobrevive ao caos sem perder nem criar dinheiro', async (_name, rules, seed) => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  server = await new TestServer().start();
  const names = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi'];
  const { code, seats } = await startTable(server, names, settingsWith(rules));
  const rng = seededRng(seed);
  server.database.latency = 1;
  const tokens = new Map(seats.map((client) => [client.playerId, client.token]));
  const counts = { accepted: 0, refused: 0, drops: 0, restarts: 0, failures: 0 };

  const reconnect = async (index: number): Promise<void> => {
    const { playerId } = seats[index]!;
    const client = await server.client();
    await client.resume(code, tokens.get(playerId)!);
    expect(client.playerId).toBe(playerId);
    seats[index] = client;
  };
  const fire = (client: TestClient, action: GameAction): Promise<void> => {
    const command = client.command(action);
    const copies = rng.int(4) === 0 ? 2 : 1;
    return Promise.all(
      Array.from({ length: copies }, async () => {
        // Sem resposta se a conexão cair no meio: não dá para esperar para sempre.
        const ack = await Promise.race([client.send('game:action', command), pause(400).then(() => null)]);
        if (ack?.ok) counts.accepted += 1;
        else counts.refused += 1;
      }),
    ).then(() => undefined);
  };

  for (let round = 0; round < ROUNDS; round++) {
    // Quem tiver a visão mais recente escolhe uma jogada válida; os demais atiram a esmo.
    const leader = seats.reduce((best, client) => (client.game!.version > best.game!.version ? client : best));
    if (leader.game!.phase === 'GAME_OVER') break;
    const shots: Promise<void>[] = [];
    for (let i = 0; i < 2; i++) {
      const { playerId, action: chosen } = chooseRandomMove(leader.game as unknown as GameState, rng);
      // Propor o fim faz parte do caos. Se a mesa concordasse, ele acabaria cedo demais para valer alguma coisa.
      const action = chosen.type === 'ANSWER_END' ? { ...chosen, agrees: false } : chosen;
      const actor = seats.find((client) => client.playerId === playerId)!;
      shots.push(fire(actor, action));
      shots.push(fire(seats[rng.int(seats.length)]!, action));
    }
    if (rng.int(12) === 0) {
      counts.failures += 1;
      if (rng.int(2) === 0) server.database.failNext('saveTransition');
      else server.database.loseNextReply('saveTransition');
    }
    if (rng.int(8) === 0) {
      counts.drops += 1;
      const index = rng.int(seats.length);
      seats[index]!.socket.disconnect();
      shots.push(reconnect(index));
    }
    await Promise.all(shots);
    if (round % 90 === 89) {
      counts.restarts += 1;
      await server.restart();
      await Promise.all(seats.map((_client, index) => reconnect(index)));
    }
  }

  server.database.latency = 0;
  await Promise.all(seats.map((_client, index) => reconnect(index)));
  await inSync(...seats);
  for (const client of seats) expect(client.game).toEqual(seats[0]!.game);

  // Os relógios são ajustados pela presença; tirando isso, banco e telas são idênticos.
  await until(() => seats.every((client) => client.room!.players.filter((player) => player.connected).length === 6));
  const db = new Database(server.databaseFile, { readonly: true });
  const row = db.prepare('SELECT state FROM Game').get() as { state: string };
  db.close();
  expect(toPublicState(JSON.parse(row.state) as GameState)).toEqual(seats[0]!.game);
  expect(server.audit()).toEqual([]);
  expect(server.replayProblems()).toEqual([]);

  // Se o caos não acontecer de verdade, este teste não vale nada.
  expect(counts.accepted).toBeGreaterThan(150);
  expect(counts.refused).toBeGreaterThan(100);
  expect(counts.drops).toBeGreaterThan(10);
  expect(counts.failures).toBeGreaterThan(5);
  expect(counts.restarts).toBeGreaterThan(0);
}, 240_000);
