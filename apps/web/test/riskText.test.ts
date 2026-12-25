import { TestGame } from '@rota/game-engine/testing';
import { expect, it } from 'vitest';
import { riskText } from '../src/features/stage/riskText';

it('diz a chance e o pior aluguel, e avisa se ele passa do que há em caixa', () => {
  const game = new TestGame();
  expect(riskText(game.state, 'a')).toBeNull();
  game.giveGroup('b', 'belem', 5);
  expect(riskText(game.state, 'a')).toBe('Chance de pagar aluguel: 6%. No pior caso, CR$\u00a0340.000 em Umarizal.');
  game.setCash('a', 339_999);
  expect(riskText(game.state, 'a')).toMatch(/em Umarizal, mais do que você tem em caixa\.$/);
  // O dono não paga a si mesmo.
  expect(riskText(game.state, 'b')).toBeNull();
});
