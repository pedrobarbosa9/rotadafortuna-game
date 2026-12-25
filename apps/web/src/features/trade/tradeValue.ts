import { getPlayer, getProperty, getTitle, redeemCost, tradeEstimate, type TradeEstimate } from '@rota/game-engine';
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

type Terms = Pick<Trade, 'fromId' | 'toId' | 'offer' | 'request'>;

/** Ninguém negocia trocados. */
const CASH_STEP = 10_000;

/**
 * O dinheiro de cada lado que deixaria a troca equilibrada, sem mexer em títulos nem cartas: um dos dois paga, e só um.
 * Null se não há o que equilibrar, se já está assim ou se quem pagaria não tem saldo.
 */
export function evenCash(state: GameView, { fromId, toId, offer, request }: Terms): { offer: Money; request: Money } | null {
  if ([offer, request].every(({ propertyIds, cardIds }) => propertyIds.length + cardIds.length === 0)) return null;
  const bare = tradeEstimate(state, { fromId, toId, offer: { ...offer, cash: 0 }, request: { ...request, cash: 0 } });
  const gap = Math.round((bare.request - bare.offer) / CASH_STEP) * CASH_STEP;
  const cash = { offer: Math.max(0, gap), request: Math.max(0, -gap) };
  const isAffordable = cash.offer <= getPlayer(state, fromId).cash && cash.request <= getPlayer(state, toId).cash;
  const isSame = cash.offer === offer.cash && cash.request === request.cash;
  return isAffordable && !isSame ? cash : null;
}

export const hasMortgaged = (state: GameView, side: TradeSide): boolean =>
  side.propertyIds.some((id) => getProperty(state, id).mortgaged);
