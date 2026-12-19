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
    timer: createTimer(state.ruleset.economy.auction.initialMs, draft.now),
  };
  draft.emit({ type: 'AUCTION_STARTED', propertyId });
}

export function minimumBid(state: GameView): Money {
  const { openingBid, minIncrement } = state.ruleset.economy.auction;
  const highest = state.auction?.highestBid;
  return highest ? highest.amount + minIncrement : openingBid;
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
  if (amount < minimumBid(state)) {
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
  const { extendMs } = draft.state.ruleset.economy.auction;
  auction.highestBid = { playerId, amount };
  auction.timer = createTimer(Math.max(extendMs, timeLeft(auction.timer, draft.now)), draft.now);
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

function closeIfDecided(draft: Draft): void {
  const { activeBidders, highestBid } = draft.state.auction!;
  const onlyWinnerLeft = activeBidders.length === 1 && highestBid?.playerId === activeBidders[0];
  if (activeBidders.length === 0 || onlyWinnerLeft) closeAuction(draft);
}

export function closeAuction(draft: Draft): void {
  const { state } = draft;
  if (!state.auction) return;
  const { propertyId, highestBid } = state.auction;
  state.auction = null;
  if (!highestBid) {
    draft.emit({ type: 'AUCTION_UNSOLD', propertyId });
    return;
  }
  const { playerId, amount } = highestBid;
  draft.emit({ type: 'AUCTION_WON', playerId, propertyId, amount });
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
    auction.timer = createTimer(draft.state.ruleset.economy.auction.initialMs, draft.now);
  }
  closeIfDecided(draft);
}
