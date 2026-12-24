import { get } from 'node:http';
import type { NewSession, RoomSettings, Session } from '@rota/shared';
import { seededRng } from '@rota/game-engine/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestServer, pause, settingsWith, turns, until, type TestClient } from './harness';

/**
 * Pedidos de sala sorteados, sem esperar um pelo outro: criar, entrar, assistir, voltar, sair, tirar alguém, cair, com
 * o banco lento e falhando. No fim, cada conexão ocupa exatamente o lugar que o servidor acha que ela ocupa. Um lugar
 * sem dono seria uma sala que nunca mais sai da memória.
 */

const PEOPLE = 6;
const REQUESTS = 140;

let server: TestServer;
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

/** Só /metrics conta a plateia. */
function spectators(): Promise<number> {
  return new Promise((done, fail) => {
    get({ host: '127.0.0.1', port: server.port, path: '/metrics' }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString()));
      response.on('end', () => done(Number(/^rota_spectators (\d+)$/m.exec(body)?.[1])));
    }).on('error', fail);
  });
}

async function shuffle(seed: number): Promise<TestClient[]> {
  const rng = seededRng(seed);
  const pick = <T>(list: readonly T[]): T => list[rng.int(list.length)]!;
  const clients = await Promise.all(Array.from({ length: PEOPLE }, () => server.client()));
  const seats: { code: string; token: string }[] = [];
  const codes: string[] = [];
  const settings = (): RoomSettings =>
    settingsWith({ allowsSpectators: rng.int(3) > 0, timeLimitMinutes: pick([null, 20]), maxPlayers: 2 + rng.int(5) });
  const keep = ({ room: { code }, token }: NewSession): void => void seats.push({ code, token });

  const requests: ((client: TestClient, index: number) => Promise<unknown> | undefined)[] = [
    (client) =>
      client.send<NewSession>('room:create', { name: 'Ana', settings: settings() }, (session) => {
        codes.push(session.room.code);
        keep(session);
      }),
    (client) => (codes.length > 0 ? client.send('room:join', { code: pick(codes.slice(-3)), name: `Gente ${rng.int(99)}` }, keep) : undefined),
    (client) => (codes.length > 0 ? client.send('room:spectate', { code: pick(codes.slice(-3)) }) : undefined),
    (client) => (seats.length > 0 ? client.send('room:resume', pick(seats.slice(-8))) : undefined),
    (client) => client.send('room:leave'),
    (client) => client.send('room:settings', settings()),
    (client) => client.send('room:add-bot'),
    (client) => client.send('game:start'),
    (client) => client.send('room:rematch'),
    (client) => {
      const target = client.room && pick(client.room.players);
      return target ? client.send(pick(['player:kick', 'player:remove-absent', 'player:bot-takeover'] as const), { playerId: target.id }) : undefined;
    },
    async (client, index) => {
      client.socket.disconnect();
      clients[index] = await server.client();
    },
    () => void server.database.failNext(pick(['saveRoom', 'saveTransition', 'createGame', 'deleteRoom'] as const)),
  ];
  // Entrar e voltar são o que mais cruza com o resto.
  const weighted = [...requests, ...requests.slice(0, 4), ...requests.slice(1, 5)];

  const running: Promise<unknown>[] = [];
  for (let i = 0; i < REQUESTS; i++) {
    const index = rng.int(PEOPLE);
    // Quem cai fica sem resposta: ninguém espera por ela.
    const answer = pick(weighted)(clients[index]!, index);
    if (answer) running.push(Promise.race([answer, pause(1_000)]));
    if (rng.int(3) === 0) await turns(rng.int(12));
    if (rng.int(40) === 0) await pause(35);
  }
  await Promise.all(running);
  await pause(150);
  return clients;
}

describe('pedidos de sala embaralhados', () => {
  it.each([
    [1, 0],
    [2, 0],
    [3, 3],
    [4, 3],
    [5, 8],
    [6, 8],
    [7, 0],
    [8, 3],
  ])('semente %i, banco com demora %i: cada conexão ocupa só o lugar que é dela', async (seed, latency) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server = await new TestServer({ hostGraceMs: 30, abandonGraceMs: 20, idleGraceMs: 40 }).start();
    server.database.latency = latency;
    const clients = await shuffle(seed);

    const seated: string[] = [];
    let watching = 0;
    for (const client of clients) {
      const answer = await client.send<Session>('game:sync');
      if (answer.ok) {
        const { room, playerId } = answer.data;
        expect(room.players.find(({ id }) => id === playerId)?.connected).toBe(true);
        seated.push(playerId);
      } else if ((await client.send('game:history', { beforeSeq: 1 })).ok) watching += 1;
    }
    expect(new Set(seated).size).toBe(seated.length);
    expect(server.connectedMembers()).toBe(seated.length);
    expect(await spectators()).toBe(watching);

    for (const client of clients) client.socket.disconnect();
    await until(() => server.connectedMembers() === 0, 'nenhum lugar depois de todos caírem');
    await expect.poll(spectators).toBe(0);
  });
});
