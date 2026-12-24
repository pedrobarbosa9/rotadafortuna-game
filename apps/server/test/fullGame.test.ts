import { chooseBotMove, seededRng } from '@rota/game-engine/testing';
import type { GameState, TableRules } from '@rota/shared';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestServer, inSync, settingsWith, startTable } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer().start();
});
afterEach(() => server.stop());

const MAX_MOVES = 6_000;

describe('partida completa pela rede', () => {
  it.each<[string, number, Partial<TableRules>]>([
    ['Clássica', 2, {}],
    ['Clássica', 4, {}],
    ['com leilão', 3, { auctionOnDecline: true }],
    ['três casas por hotel, sem dobrar o aluguel', 2, { housesPerHotel: 3, hotelRentPercent: 150, doublesFullGroupRent: false }],
  ])(
    '%s, com %i jogadores vai do início à vitória com todos em sincronia',
    async (_name, count, rules) => {
      const names = ['Ana', 'Bia', 'Caio', 'Duda'].slice(0, count);
      const { seats } = await startTable(server, names, settingsWith(rules));
      const rng = seededRng(count * 31);
      const leader = seats[0]!;

      let moves = 0;
      while (leader.game!.phase !== 'GAME_OVER' && moves < MAX_MOVES) {
        // O bot decide só com a visão pública, exatamente o que um navegador recebe.
        const { playerId, action } = chooseBotMove(leader.game as unknown as GameState, rng);
        const actor = seats.find((client) => client.playerId === playerId)!;
        await inSync(...seats);
        await actor.act(action);
        await inSync(...seats);
        moves += 1;
      }

      expect(leader.game!.phase).toBe('GAME_OVER');
      for (const client of seats) expect(client.game).toEqual(leader.game);
      for (const client of seats) expect(client.events).toEqual(leader.events);

      const db = new Database(server.databaseFile, { readonly: true });
      const row = db.prepare('SELECT version, winnerId, phase FROM Game').get();
      const stored = db.prepare('SELECT COUNT(*) AS total FROM GameEvent').get();
      db.close();
      expect(row).toEqual({
        version: leader.game!.version,
        winnerId: leader.game!.result!.winnerId,
        phase: 'GAME_OVER',
      });
      expect(stored).toEqual({ total: leader.game!.eventSeq });
      expect(server.audit()).toEqual([]);
      expect(server.replayProblems()).toEqual([]);
    },
    240_000,
  );
});
