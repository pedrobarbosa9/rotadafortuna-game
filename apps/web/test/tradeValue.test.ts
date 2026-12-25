import { describe, expect, it } from 'vitest';
import { tradeEstimate } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { EMPTY_SIDE, estimateFor } from '../src/features/trade/tradeValue';

describe('a estimativa para quem lê', () => {
  const read = (cash: number) => {
    const { state } = new TestGame().give('a', 'umarizal');
    const terms = { fromId: 'a', toId: 'b', offer: { ...EMPTY_SIDE, propertyIds: ['umarizal'] }, request: { ...EMPTY_SIDE, cash } };
    const estimate = tradeEstimate(state, terms);
    return { a: estimateFor(estimate, terms, 'a', 'Bia'), b: estimateFor(estimate, terms, 'b', 'Ana') };
  };

  it('cada um lê o seu lado: o que entrega vem primeiro, e a vantagem é a do outro', () => {
    // Umarizal vale 90 mil de tabela e três visitas de 7 mil.
    expect(read(200_000)).toEqual({
      a: { given: 111_000, received: 200_000, verdict: 'melhor para você' },
      b: { given: 200_000, received: 111_000, verdict: 'melhor para Ana' },
    });
  });

  it('uma diferença pequena não vira vantagem de ninguém', () => {
    const { a, b } = read(110_000);
    expect([a.verdict, b.verdict]).toEqual(['troca equilibrada', 'troca equilibrada']);
  });
});
