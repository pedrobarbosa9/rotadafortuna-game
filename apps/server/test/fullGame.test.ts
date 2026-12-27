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
/** Todas as regras opcionais juntas: cada uma guarda algo no estado que um reinício e o replay precisam manter. */
const EVERYTHING: Partial<TableRules> = { festival: true, startingTitles: 2, buildRule: 'ON_VISIT', auctionOnDecline: true };

describe('partida completa pela rede', () => {
  it.each<[string, number, Partial<TableRules>, number?]>([
    ['com todas as regras opcionais e três reinícios', 3, EVERYTHING, 80],
    ['Clássica', 2, {}],
    ['Clássica', 4, {}],
    ['com leilão', 3, { auctionOnDecline: true }],
    ['três casas por hotel, sem dobrar o aluguel', 2, { housesPerHotel: 3, hotelRentPercent: 150, doublesFullGroupRent: false }],
  ])(
    '%s, com %i jogadores vai do início à vitória com todos em sincronia',
    async (_name, count, rules, restartEvery = Infinity) => {
      // Com dados de verdade, uma partida a dois às vezes passa do limite de jogadas por azar, sem defeito nenhum.
      server.dice.source = seededRng(count * 17);
      const names = ['Ana', 'Bia', 'Caio', 'Duda'].slice(0, count);
      const { code, seats } = await startTable(server, names, settingsWith(rules));
      const rng = seededRng(count * 31);
      let leader = seats[0]!;

      let moves = 0;
      while (leader.game!.phase !== 'GAME_OVER' && moves < MAX_MOVES) {
        // O bot decide só com a visão pública, exatamente o que um navegador recebe.
        const { playerId, action } = chooseBotMove(leader.game as unknown as GameState, rng);
        const actor = seats.find((client) => client.playerId === playerId)!;
        await inSync(...seats);
        await actor.act(action);
        await inSync(...seats);
        moves += 1;
        if (moves % restartEvery !== 0 || moves > 3 * restartEvery) continue;
        const before = leader.game;
        const tokens = seats.map(({ token }) => token);
        await server.restart();
        for (const [i, token] of tokens.entries()) {
          seats[i] = await server.client();
          await seats[i].resume(code, token!);
        }
        leader = seats[0]!;
        expect(leader.game!.festival).toEqual(before!.festival);
        expect(leader.game!.bank).toEqual(before!.bank);
      }

      expect(leader.game!.phase).toBe('GAME_OVER');
      for (const client of seats) expect(client.game).toEqual(leader.game);
      // Quem voltou depois de um reinício recebe só os últimos acontecimentos.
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
