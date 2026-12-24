import { getProperty, getTitle, redeemCost, type TradeEstimate } from '@rota/game-engine';
import { formatMoney, type GameView, type Money, type PlayerId, type Trade, type TradeSide } from '@rota/shared';

export const EMPTY_SIDE: TradeSide = { cash: 0, propertyIds: [], cardIds: [] };

/** Valor de referência de um lado: dinheiro mais preço de tabela, descontado o resgate de hipotecas. */
export function referenceValue(state: GameView, side: TradeSide): Money {
  return side.propertyIds.reduce((sum, id) => {
    const debt = getProperty(state, id).mortgaged ? redeemCost(state, id) : 0;
    return sum + getTitle(id).price - debt;
  }, side.cash);
}

/** O veredicto para quem lê, sempre com o que ele entrega primeiro. */
export function estimateText(estimate: TradeEstimate, { fromId }: Pick<Trade, 'fromId'>, myId: PlayerId): string {
  const [given, received] = fromId === myId ? [estimate.offer, estimate.request] : [estimate.request, estimate.offer];
  const verdict =
    estimate.favors === null ? 'aproximadamente equivalente' : estimate.favors === myId ? 'vantagem para você' : 'vantagem para o outro lado';
  return `Estimativa com preço e aluguel: ${verdict}. Você entrega cerca de ${formatMoney(given)} e recebe ${formatMoney(received)}.`;
}

export const hasMortgaged = (state: GameView, side: TradeSide): boolean =>
  side.propertyIds.some((id) => getProperty(state, id).mortgaged);
