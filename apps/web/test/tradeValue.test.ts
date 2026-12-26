import { expect, it } from 'vitest';
import { EMPTY_SIDE, isEmptySide, listPrice } from '../src/features/trade/tradeValue';

it('o ponto de partida é o preço da escritura, sem dizer quanto o título vale para quem', () => {
  expect(listPrice({ cash: 500_000, propertyIds: ['umarizal', 'urca'], cardIds: [] })).toBe(90_000 + 360_000);
  expect(listPrice(EMPTY_SIDE)).toBe(0);
});

it('um lado só está vazio sem dinheiro, títulos nem cartas', () => {
  expect(isEmptySide(EMPTY_SIDE)).toBe(true);
  for (const side of [{ cash: 10_000 }, { propertyIds: ['urca'] }, { cardIds: ['carta'] }]) expect(isEmptySide({ ...EMPTY_SIDE, ...side })).toBe(false);
});
