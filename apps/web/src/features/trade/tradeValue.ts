import { getProperty, getTitle, redeemCost, type TradeEstimate } from '@rota/game-engine';
import type { GameView, Money, PlayerId, Trade, TradeSide } from '@rota/shared';

export const EMPTY_SIDE: TradeSide = { cash: 0, propertyIds: [], cardIds: [] };

/** Valor de referência de um lado: dinheiro mais preço de tabela, descontado o resgate de hipotecas. */
export function referenceValue(state: GameView, side: TradeSide): Money {
  return side.propertyIds.reduce((sum, id) => {
    const debt = getProperty(state, id).mortgaged ? redeemCost(state, id) : 0;
    return sum + getTitle(id).price - debt;
  }, side.cash);
}

/** O veredicto para quem lê, e quanto cada lado vale pelo preço e pelo aluguel que deve render. */
export function estimateFor(estimate: TradeEstimate, { fromId }: Pick<Trade, 'fromId'>, myId: PlayerId, otherName: string) {
  const [given, received] = fromId === myId ? [estimate.offer, estimate.request] : [estimate.request, estimate.offer];
  const verdict = estimate.favors === null ? 'troca equilibrada' : `melhor para ${estimate.favors === myId ? 'você' : otherName}`;
  return { given, received, verdict };
}

export const hasMortgaged = (state: GameView, side: TradeSide): boolean =>
  side.propertyIds.some((id) => getProperty(state, id).mortgaged);
