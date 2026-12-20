import { afterEach, beforeEach, expect, it } from 'vitest';
import { connectDatabase, type Database } from '../src/database/client';
import { RoomRepository } from '../src/database/roomRepository';
import { Room } from '../src/rooms/room';
import { newRoomCode } from '../src/services/identity';
import { TestServer } from './harness';

let server: TestServer;
let db: Database;
beforeEach(async () => {
  server = await new TestServer().start();
  db = connectDatabase(server.databaseFile);
});
afterEach(async () => {
  await db.$disconnect();
  await server.stop();
});

const SETTINGS = { maxPlayers: 6, rulesetId: 'tradicional', timeLimitMinutes: null } as const;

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
