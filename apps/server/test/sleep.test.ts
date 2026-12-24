import { timeLeft } from '@rota/game-engine';
import type { Timer } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestServer, inSync, pause, settingsWith, startTable, until, type TestClient } from './harness';

/**
 * Para quem lê o relógio, um computador que dormiu e um que teve a hora acertada são iguais: entre uma olhada e
 * outra passou tempo demais, ou de menos.
 */
const MINUTE = 60_000;
let server: TestServer;
let skipped = 0;
/** O que estava gravado ao dormir. Um aparelho pode ainda não ter recebido a última jogada de antes. */
let versionBefore = 0;
/** O servidor dorme e os aparelhos não. Aqui eles dividem o relógio, e o cliente daria a conexão por morta. */
function sleepFor(ms: number, ...awake: TestClient[]): void {
  for (const { socket } of awake) Object.assign(socket.io.engine, { _pingTimeoutTime: Infinity });
  versionBefore = server.savedGame().version;
  skipped += ms;
}

beforeEach(async () => {
  const real = Date.now;
  skipped = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => real() + skipped);
  server = await new TestServer({ abandonGraceMs: MINUTE, idleGraceMs: MINUTE }).start();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

const TIMED = settingsWith({ timeLimitMinutes: 30 });
const left = (timer: Timer | null | undefined): number => timeLeft(timer!, Date.now());
/** O servidor percebe sozinho, sem ninguém tocar em nada. */
const noticed = (client: TestClient): Promise<void> =>
  until(() => client.game!.version > versionBefore, 'o servidor perceber o salto');

describe('o computador do servidor dormiu', () => {
  it('a partida com tempo continua de onde estava, em vez de acabar', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
    const [ana, bia] = [seats[0]!, seats[1]!];
    sleepFor(45 * MINUTE, ...seats);
    await noticed(ana);
    await inSync(ana, bia);
    expect(ana.game!.phase).toBe('WAITING_FOR_ROLL');
    expect(left(ana.game!.clock)).toBeGreaterThan(29.8 * MINUTE);
    expect(left(ana.game!.turnTimer)).toBeGreaterThan(80_000);

    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    expect(ana.game!.phase).toBe('WAITING_FOR_PURCHASE_DECISION');
    expect(left(server.savedGame().clock)).toBeGreaterThan(29.8 * MINUTE);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });

  it('nem se a primeira notícia depois de acordar for uma jogada', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
    sleepFor(45 * MINUTE, ...seats);
    server.dice.next(3, 4);
    await seats[0]!.act({ type: 'ROLL' });
    await pause(100);
    expect(seats[0]!.game!.phase).toBe('WAITING_FOR_PURCHASE_DECISION');
    expect(left(seats[0]!.game!.clock)).toBeGreaterThan(29.8 * MINUTE);
  });

  it('nem se for a queda de quem tinha a vez, que para os relógios', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
    sleepFor(45 * MINUTE, ...seats);
    seats[0]!.socket.disconnect();
    await until(() => seats[1]!.game!.clock!.runningSince === null, 'o relógio parar');
    expect(seats[1]!.game!.clock!.remainingMs).toBeGreaterThan(29.8 * MINUTE);
    expect(seats[1]!.game!.turnTimer!.remainingMs).toBeGreaterThan(80_000);
  });

  it('nem se o banco falhar bem nessa hora: os relógios ficam parados, e a jogada seguinte os acerta', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.database.failNext('saveTransition');
    sleepFor(45 * MINUTE, ...seats);
    server.dice.next(3, 4);
    await seats[0]!.act({ type: 'ROLL' });
    expect(seats[0]!.game!.phase).toBe('WAITING_FOR_PURCHASE_DECISION');
    const { clock } = seats[0]!.game!;
    expect(clock!.runningSince).not.toBeNull();
    expect(left(clock)).toBeGreaterThan(29.8 * MINUTE);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });

  it('o leilão espera quem ainda queria dar lance', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ auctionOnDecline: true }));
    const [ana, bia] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    await ana.act({ type: 'DECLINE_PURCHASE' });
    sleepFor(10 * MINUTE, ...seats);
    await noticed(bia);
    expect(bia.game!.phase).toBe('AUCTION');
    expect(left(bia.game!.auction!.timer)).toBeGreaterThan(15_000);
    await bia.act({ type: 'BID', amount: bia.game!.ruleset.economy.auction.openingBid });
  });

  it('não conta como ausência de quem caiu antes, nem como demora de quem tem a vez', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [ana, bia, caio] = [seats[0]!, seats[1]!, seats[2]!];
    caio.socket.disconnect();
    await until(() => bia.room!.players.some((player) => player.removableAt !== null), 'a queda aparecer');
    const removableAt = (): number => bia.room!.players.find(({ id }) => id === caio.playerId)!.removableAt!;
    const [couldRemove, couldSkip] = [removableAt(), bia.idleAt!];

    sleepFor(10 * MINUTE, ...seats);
    await until(() => removableAt() > couldRemove && bia.idleAt! > couldSkip, 'os prazos andarem');
    expect(removableAt() - Date.now()).toBeGreaterThan(50_000);
    expect(bia.idleAt! - Date.now()).toBeGreaterThan(50_000);
    expect(await bia.refused('player:remove-absent', { playerId: caio.playerId })).toBe('NOT_ALLOWED');
    expect(await bia.refused('player:remove-absent', { playerId: ana.playerId })).toBe('NOT_ALLOWED');
  });
});

it('a hora do computador foi atrasada: o tempo segue contando, sem parar até a hora antiga chegar', async () => {
  const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
  sleepFor(-60 * MINUTE, ...seats);
  await noticed(seats[0]!);
  const before = left(seats[0]!.game!.clock);
  expect(before).toBeGreaterThan(29.8 * MINUTE);
  await pause(300);
  expect(left(seats[0]!.game!.clock)).toBeLessThan(before - 200);
});

it('uma pausa curta não é sono: o prazo continua contando', async () => {
  const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
  const { version } = seats[0]!.game!;
  sleepFor(2_000, ...seats);
  await pause(1_500);
  expect(seats[0]!.game!.version).toBe(version);
  expect(left(seats[0]!.game!.clock)).toBeLessThan(30 * MINUTE - 3_000);
});
