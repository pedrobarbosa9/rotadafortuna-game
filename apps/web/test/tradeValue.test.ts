import { describe, expect, it } from 'vitest';
import { tradeEstimate } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { EMPTY_SIDE, estimateFor, evenCash } from '../src/features/trade/tradeValue';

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

describe('o dinheiro que equilibra a troca', () => {
  const titles = (...propertyIds: string[]) => ({ ...EMPTY_SIDE, propertyIds });
  const table = () => new TestGame().give('a', 'umarizal').give('b', 'cidade-velha').give('b', 'urca');

  it('quem recebe mais paga a diferença, em dezenas de mil', () => {
    const { state } = table();
    const deal = { fromId: 'a', toId: 'b', offer: EMPTY_SIDE, request: titles('cidade-velha') };
    const even = evenCash(state, deal)!;
    expect(even.request).toBe(0);
    expect(even.offer % 10_000).toBe(0);
    expect(even.offer).toBeGreaterThan(70_000);
    const settled = { ...deal, offer: { ...deal.offer, cash: even.offer } };
    expect(tradeEstimate(state, settled).favors).toBeNull();
    // Já equilibrada, não há o que sugerir.
    expect(evenCash(state, settled)).toBeNull();
  });

  it('dinheiro que já estava do lado errado sai, em vez de os dois pagarem', () => {
    const { state } = table();
    const even = evenCash(state, { fromId: 'a', toId: 'b', offer: { ...titles('umarizal'), cash: 0 }, request: { ...titles('urca'), cash: 300_000 } })!;
    expect(even.request).toBe(0);
    expect(even.offer).toBeGreaterThan(200_000);
  });

  it('não sugere o que ninguém pode pagar, nem dinheiro por dinheiro', () => {
    const { state } = table().setCash('a', 50_000);
    expect(evenCash(state, { fromId: 'a', toId: 'b', offer: EMPTY_SIDE, request: titles('urca') })).toBeNull();
    expect(evenCash(state, { fromId: 'a', toId: 'b', offer: { ...EMPTY_SIDE, cash: 10_000 }, request: EMPTY_SIDE })).toBeNull();
  });
});
