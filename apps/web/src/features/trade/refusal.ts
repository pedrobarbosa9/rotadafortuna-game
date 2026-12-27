import { checkTradeTerms } from '@rota/game-engine';
import type { GameEvent, GameView, PlayerId, Trade, TradeSide } from '@rota/shared';

/** Depois disto a mesa já é outra, e lembrar do "não" só atrapalharia. */
const TURNS_REMEMBERED = 12;

type Terms = Pick<Trade, 'toId' | 'offer' | 'request'>;

/**
 * A última proposta desta pessoa, se foi recusada há pouco e ainda pode ser feita: é dela que se parte para melhorar a
 * oferta. Uma proposta mais nova, qualquer que tenha sido o fim dela, toma o lugar.
 */
export function lastRefusal(history: readonly GameEvent[], game: GameView, myId: PlayerId): Trade | null {
  let turns = 0;
  for (let i = history.length - 1; i >= 0 && turns < TURNS_REMEMBERED; i--) {
    const event = history[i]!;
    if (event.type === 'TURN_STARTED') turns += 1;
    if (event.type === 'TRADE_PROPOSED' && event.trade.fromId === myId) return null;
    if (event.type === 'TRADE_CLOSED' && event.trade.fromId === myId) {
      return event.outcome === 'DECLINED' && !checkTradeTerms(game, event.trade) ? event.trade : null;
    }
  }
  return null;
}

const sameItems = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id) => b.includes(id));
const sameSide = (a: TradeSide, b: TradeSide): boolean =>
  a.cash === b.cash && sameItems(a.propertyIds, b.propertyIds) && sameItems(a.cardIds, b.cardIds);

export const isSameOffer = (a: Terms, b: Terms): boolean => a.toId === b.toId && sameSide(a.offer, b.offer) && sameSide(a.request, b.request);

/** Se alguém quer da mesma pessoa os mesmos títulos que já pediu. */
export const asksTheSame = (refusal: Trade, toId: PlayerId | undefined, wanted: TradeSide | undefined): boolean =>
  refusal.toId === toId && wanted !== undefined && sameItems(refusal.request.propertyIds, wanted.propertyIds);
