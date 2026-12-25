import { applyAction } from '@rota/game-engine';
import { TestGame, chooseBotMove, seededRng } from '@rota/game-engine/testing';
import type { PlayerState } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { medalsOf } from '../src/features/endgame/medals';

const plain = (text: string): string => text.replaceAll('\u00a0', ' ');

/** Uma mesa em que só mudam os números de cada pessoa. */
function medals(...stats: Partial<PlayerState['stats']>[]) {
  const { players } = new TestGame({ players: stats.length }).state;
  Object.values(players).forEach((player, i) => Object.assign(player.stats, stats[i]));
  return Object.values(medalsOf({ players })).map(({ name, why }) => `${name}: ${plain(why)}`);
}

describe('medalhas', () => {
  it('cada pessoa leva a do que fez mais que todas', () => {
    expect(medals({ buildings: 9, rentReceived: 100_000 }, { rentPaid: 80_000 }, { trades: 4 })).toEqual([
      'Cobrança em dia: recebeu CR$ 100.000 de aluguel',
      'Melhor inquilino: pagou CR$ 80.000 de aluguel',
      'Bom de conversa: 4 trocas fechadas',
    ]);
  });

  it('quem lidera em várias coisas fica com aquela em que fez a maior parte', () => {
    expect(medals({ buildings: 10, laps: 6 }, { buildings: 9, laps: 2 })[0]).toBe('Pé na estrada: 6 voltas no tabuleiro');
  });

  it('empate não é de ninguém, e o que todo mundo faz não é feito', () => {
    expect(medals({ laps: 5, trades: 1 }, { laps: 5 })).toEqual(['Espírito esportivo: 5 voltas no tabuleiro', 'Espírito esportivo: 5 voltas no tabuleiro']);
    expect(medals({ laps: 1 }, {})).toEqual(['Espírito esportivo: 1 volta no tabuleiro', 'Espírito esportivo: ficou até o fim']);
  });

  it('em partidas de verdade ninguém fica sem, e um feito nunca tem dois donos', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let { state } = new TestGame({ players: 4 });
      const rng = seededRng(seed);
      for (let i = 0; i < 500 && state.phase !== 'GAME_OVER'; i++) {
        const { playerId, action } = chooseBotMove(state, rng);
        ({ state } = applyAction(state, playerId, action, { rng, now: i }));
      }
      const names = Object.values(medalsOf(state)).map(({ name }) => name);
      expect(names).toHaveLength(4);
      const feats = names.filter((name) => name !== 'Espírito esportivo');
      expect(new Set(feats).size).toBe(feats.length);
    }
  });
});
