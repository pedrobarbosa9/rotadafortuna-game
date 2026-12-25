import type { GameView, Money, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { activePlayers, getPlayer, getProperty } from '../core/selectors';
import { createTimer, timeLeft } from '../core/timer';

export function startAuction(draft: Draft, propertyId: PropertyId): void {
  const { state } = draft;
  state.auction = {
    propertyId,
    highestBid: null,
    activeBidders: activePlayers(state).map((player) => player.id),
    bids: 0,
    timer: createTimer(state.ruleset.economy.auction.initialMs, draft.now),
  };
  draft.emit({ type: 'AUCTION_STARTED', propertyId });
  closeIfDecided(draft);
}

export function minimumBid(state: GameView): Money {
  const { openingBid, minIncrement } = state.ruleset.economy.auction;
  const highest = state.auction?.highestBid;
  return highest ? highest.amount + minIncrement : openingBid;
}

/**
 * Quem ainda pode mudar o resultado: não saiu e tem saldo para o próximo lance, ou é dono do maior. O saldo não
 * muda durante o leilão, então quem ficou para trás não volta, a menos que a disputa recomece do zero.
 */
export function contenders(state: GameView): PlayerId[] {
  if (!state.auction) return [];
  const { activeBidders, highestBid } = state.auction;
  const minimum = minimumBid(state);
  return activeBidders.filter((id) => id === highestBid?.playerId || getPlayer(state, id).cash >= minimum);
}

export function checkPassBid(state: GameView, playerId: PlayerId): Violation {
  if (!state.auction) return new RuleError('WRONG_PHASE', 'Não há leilão em andamento.');
  if (!state.auction.activeBidders.includes(playerId)) {
    return new RuleError('INVALID_BID', 'Você já saiu deste leilão.');
  }
  if (state.auction.highestBid?.playerId === playerId) {
    return new RuleError('INVALID_BID', 'O maior lance já é seu.');
  }
  return null;
}

export function checkBid(state: GameView, playerId: PlayerId, amount: Money): Violation {
  const denied = checkPassBid(state, playerId);
  if (denied) return denied;
  if (!Number.isSafeInteger(amount) || amount < minimumBid(state)) {
    return new RuleError('INVALID_BID', 'Seu lance precisa superar o atual pelo incremento mínimo.');
  }
  if (amount > getPlayer(state, playerId).cash) {
    return new RuleError('INSUFFICIENT_FUNDS', 'Você não pode oferecer mais do que tem em caixa.');
  }
  return null;
}

export function placeBid(draft: Draft, playerId: PlayerId, amount: Money): void {
  assertAllowed(checkBid(draft.state, playerId, amount));
  const auction = draft.state.auction!;
  const { extendMs, fullExtendBids, lateExtendMs } = draft.state.ruleset.economy.auction;
  auction.highestBid = { playerId, amount };
  auction.bids += 1;
  const guaranteed = auction.bids > fullExtendBids ? lateExtendMs : extendMs;
  auction.timer = createTimer(Math.max(guaranteed, timeLeft(auction.timer, draft.now)), draft.now);
  draft.emit({ type: 'BID_PLACED', playerId, propertyId: auction.propertyId, amount });
  closeIfDecided(draft);
}

export function passBid(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkPassBid(draft.state, playerId));
  const auction = draft.state.auction!;
  auction.activeBidders = auction.activeBidders.filter((id) => id !== playerId);
  draft.emit({ type: 'BID_PASSED', playerId, propertyId: auction.propertyId });
  closeIfDecided(draft);
}

/** Acaba quando ninguém além do dono do maior lance pode dar outro. */
function closeIfDecided(draft: Draft): void {
  const leaderId = draft.state.auction!.highestBid?.playerId;
  if (contenders(draft.state).every((id) => id === leaderId)) closeAuction(draft);
}

export function closeAuction(draft: Draft): void {
  const { state } = draft;
  if (!state.auction) return;
  const { propertyId, highestBid, timer } = state.auction;
  // Quem olhava o relógio precisa saber por que ele não chegou ao fim.
  const isEarly = timeLeft(timer, draft.now) > 0;
  state.auction = null;
  if (!highestBid) {
    draft.emit({ type: 'AUCTION_UNSOLD', propertyId, isEarly });
    return;
  }
  const { playerId, amount } = highestBid;
  draft.emit({ type: 'AUCTION_WON', playerId, propertyId, amount, isEarly });
  draft.transfer(playerId, 'BANK', amount, 'AUCTION', propertyId);
  getProperty(state, propertyId).ownerId = playerId;
  getPlayer(state, playerId).stats.purchases += 1;
}

/** Retira um eliminado do leilão. Se o maior lance era dele, a disputa recomeça do zero. */
export function removeBidder(draft: Draft, playerId: PlayerId): void {
  const { auction } = draft.state;
  if (!auction) return;
  auction.activeBidders = auction.activeBidders.filter((id) => id !== playerId);
  if (auction.highestBid?.playerId === playerId) {
    auction.highestBid = null;
    auction.bids = 0;
    auction.timer = createTimer(draft.state.ruleset.economy.auction.initialMs, draft.now);
  }
  closeIfDecided(draft);
}
