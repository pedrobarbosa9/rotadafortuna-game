import { getProperty, getTitle, redeemCost } from '@rota/game-engine';
import type { GameView, Money, TradeSide } from '@rota/shared';

export const EMPTY_SIDE: TradeSide = { cash: 0, propertyIds: [], cardIds: [] };

/** Valor de referência de um lado: dinheiro mais preço de tabela, descontado o resgate de hipotecas. */
export function referenceValue(state: GameView, side: TradeSide): Money {
  return side.propertyIds.reduce((sum, id) => {
    const debt = getProperty(state, id).mortgaged ? redeemCost(state, id) : 0;
    return sum + getTitle(id).price - debt;
  }, side.cash);
}

export const hasMortgaged = (state: GameView, side: TradeSide): boolean =>
  side.propertyIds.some((id) => getProperty(state, id).mortgaged);
