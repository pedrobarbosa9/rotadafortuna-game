import { describe, expect, it } from 'vitest';
import { tradeEstimate } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { EMPTY_SIDE, estimateText } from '../src/features/trade/tradeValue';

const plain = (text: string): string => text.replaceAll('\u00a0', ' ');

describe('a frase da estimativa', () => {
  const read = (cash: number) => {
    const { state } = new TestGame().give('a', 'umarizal');
    const terms = { fromId: 'a', toId: 'b', offer: { ...EMPTY_SIDE, propertyIds: ['umarizal'] }, request: { ...EMPTY_SIDE, cash } };
    const estimate = tradeEstimate(state, terms);
    return { a: plain(estimateText(estimate, terms, 'a')), b: plain(estimateText(estimate, terms, 'b')) };
  };

  it('cada um lê o seu lado: o que entrega vem primeiro, e a vantagem é a do outro', () => {
    // Umarizal vale 90 mil de tabela e três visitas de 7 mil.
    expect(read(200_000)).toEqual({
      a: 'Estimativa com preço e aluguel: vantagem para você. Você entrega cerca de CR$ 111.000 e recebe CR$ 200.000.',
      b: 'Estimativa com preço e aluguel: vantagem para o outro lado. Você entrega cerca de CR$ 200.000 e recebe CR$ 111.000.',
    });
  });

  it('uma diferença pequena não vira vantagem de ninguém', () => {
    const { a, b } = read(110_000);
    expect(a).toContain('aproximadamente equivalente');
    expect(b).toContain('aproximadamente equivalente');
  });
});
