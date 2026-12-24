import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectDatabase, emptyWriteAheadLog, type Database } from '../src/database/client';
import { RoomRepository } from '../src/database/roomRepository';
import { Room } from '../src/rooms/room';
import { newRoomCode } from '../src/services/identity';
import { TestServer, inSync, settingsWith, startTable, until } from './harness';
import { IS_SQLITE } from './testDatabase';

let server: TestServer;
let db: Database;
beforeEach(async () => {
  server = await new TestServer().start();
  db = await connectDatabase(server.databaseFile);
});
afterEach(async () => {
  await db.$disconnect();
  await server.stop();
});

const SETTINGS = settingsWith();

it.runIf(IS_SQLITE)('cada jogada confirmada já está no disco, mesmo se faltar energia', async () => {
  // 2 é FULL. Com 1 (NORMAL) o jogo ficaria mais rápido e perderia as últimas jogadas em uma queda de luz.
  expect(await db.$queryRaw`PRAGMA journal_mode`).toEqual([{ journal_mode: 'wal' }]);
  expect(await db.$queryRaw`PRAGMA synchronous`).toMatchObject([{ synchronous: 2n }]);
});

it('uma sala desfazendo a própria gravação não desfaz a de outra sala', async () => {
  const repository = new RoomRepository(db);
  const lost: number[] = [];
  for (let moment = 0; moment < 24; moment++) {
    const code = newRoomCode();
    await repository.saveRoom(new Room(`sala-${moment}`, code, 'x', { ...SETTINGS }));
    const other = db.$transaction(async (tx) => {
      for (let i = 0; i < 4; i++) await tx.room.count();
      throw new Error('a outra sala desfaz');
    });
    other.catch(() => undefined);
    // O driver responde sem ceder o laço de eventos: só microtarefas caem no meio da transação.
    for (let i = 0; i < moment; i++) await Promise.resolve();
    await repository.deleteRoom(`sala-${moment}`);
    await expect(other).rejects.toThrow('desfaz');
    if (await repository.isCodeTaken(code)) lost.push(moment);
  }
  expect(lost).toEqual([]);
});

describe.runIf(IS_SQLITE)('o que foi apagado some mesmo do disco', () => {
  /** Em quais arquivos do banco o texto ainda pode ser lido. */
  const filesWith = (text: string): string[] =>
    ['', '-wal'].filter((suffix) => {
      const file = `${server.databaseFile}${suffix}`;
      return existsSync(file) && readFileSync(file).includes(text);
    });

  /** Uma partida com algumas jogadas, para os apelidos se espalharem por estados e eventos. No fim, todos fecham a página. */
  async function playedRoom(names: string[]): Promise<string> {
    const { code, seats } = await startTable(server, names);
    for (const player of [...seats, ...seats]) {
      server.dice.next(4, 6);
      await player.act({ type: 'ROLL' });
      await player.act({ type: 'END_TURN' });
      await inSync(...seats);
    }
    for (const player of seats) player.socket.disconnect();
    await until(() => server.connectedMembers() === 0, 'todos fora');
    return code;
  }

  /** Outro programa com uma leitura aberta: enquanto durar, o `-wal` não pode ser esvaziado. */
  async function startReader(): Promise<ChildProcess> {
    const reader = spawn(process.execPath, [
      '-e',
      `const db = new (require('better-sqlite3'))(process.argv[1]);
       db.exec('BEGIN'); db.prepare('SELECT COUNT(*) FROM Room').get();
       console.log('lendo'); process.stdin.once('data', () => process.exit());`,
      server.databaseFile,
    ]);
    await once(reader.stdout, 'data');
    return reader;
  }

  async function stopReader(reader: ChildProcess): Promise<void> {
    reader.stdin!.write('sair');
    await once(reader, 'exit');
  }

  it('os apelidos de uma sala vencida, com o servidor no ar', async () => {
    // O servidor usa uma conexão só. A do teste atrapalharia o que se quer medir.
    await db.$disconnect();
    const code = await playedRoom(['Zuleica', 'Quiteria']);
    await playedRoom(['Teodoro', 'Bia']);
    expect(filesWith('Zuleica')).not.toEqual([]);
    server.ageRoom(code, 24 * 40);
    await server.sweep();
    expect(server.roomIsSaved(code)).toBe(false);
    expect([...filesWith('Zuleica'), ...filesWith('Quiteria')]).toEqual([]);
    expect(filesWith('Teodoro')).not.toEqual([]);
  });

  it('se uma jogada estiver sendo gravada, ou outro programa lendo, não espera: tenta na limpeza seguinte', async () => {
    const repository = new RoomRepository(db);
    const room = new Room('sala-x', newRoomCode(), 'Hermengarda', { ...SETTINGS });
    await repository.saveRoom(room);
    await repository.deleteRoom(room.id);
    await db.$transaction(async (tx) => {
      await tx.room.count();
      await repository.eraseTraces();
    });
    expect(filesWith('Hermengarda')).toEqual(['-wal']);

    // Sem nada novo no `-wal`, o leitor não dependeria dele, e a limpeza terminaria.
    await repository.saveRoom(room);
    await repository.deleteRoom(room.id);
    const reader = await startReader();
    const start = performance.now();
    expect(await emptyWriteAheadLog(db)).toBe(false);
    expect(performance.now() - start).toBeLessThan(1_000);
    await stopReader(reader);

    await repository.eraseTraces();
    expect(filesWith('Hermengarda')).toEqual([]);
  });

  it('a cópia tirada com o `-wal` ainda cheio já sai sem os apelidos', async () => {
    const code = await playedRoom(['Zuleica', 'Quiteria']);
    await playedRoom(['Teodoro', 'Bia']);
    const reader = await startReader();
    server.ageRoom(code, 24 * 40);
    await server.sweep();
    expect(filesWith('Zuleica')).toEqual(['-wal']);

    const copy = `${server.databaseFile}.copia`;
    execFileSync(process.execPath, [resolve(import.meta.dirname, '../../../scripts/backup.mjs'), copy], {
      env: { ...process.env, DATABASE_URL: `file:${server.databaseFile}` },
    });
    const content = readFileSync(copy);
    expect(['Zuleica', 'Quiteria', 'Teodoro'].map((name) => content.includes(name))).toEqual([false, false, true]);
    await stopReader(reader);
  });

  it('não mexe na espera das outras salas, que seriam recusadas se outro programa estivesse gravando', async () => {
    const cleaning = emptyWriteAheadLog(db);
    // Pedido no mesmo instante, como o de outra sala: cai entre um comando e outro da limpeza.
    expect(await db.$queryRaw`PRAGMA busy_timeout`).toEqual([{ timeout: 5_000n }]);
    expect(await cleaning).toBe(true);
  });
});
