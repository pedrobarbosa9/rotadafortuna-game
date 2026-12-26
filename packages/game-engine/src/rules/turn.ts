import type { GameView, PlayerId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { rollDie } from '../core/rng';
import { activeOpponents, activePlayers, getPlayer, getProperty, hasReachedGoal, isActive } from '../core/selectors';
import { getTitle } from '../data/titles';
import { startAuction } from './auction';
import { settleDebts } from './debt';
import { finishByCount, finishGame } from './endgame';
import { isEndAgreed } from './ending';
import { moveFestival } from './festival';
import { mustPayBail, release, sendToJail } from './jail';
import { advance } from './movement';
import { checkTurn } from './permissions';

// --- Dados -----------------------------------------------------------------

export function checkRoll(state: GameView, playerId: PlayerId): Violation {
  const denied = checkTurn(state, playerId, 'WAITING_FOR_ROLL', 'JAIL_DECISION');
  if (denied) return denied;
  return mustPayBail(state, playerId)
    ? new RuleError('BAIL_REQUIRED', 'Suas tentativas acabaram. Pague a fiança para sair da detenção.')
    : null;
}

export function roll(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  assertAllowed(checkRoll(state, playerId));
  const dice: [number, number] = [rollDie(draft.rng), rollDie(draft.rng)];
  state.dice = dice;
  state.hasRolled = true;
  state.extraRoll = false;
  state.openVisit = null;

  if (getPlayer(state, playerId).jailed) rollInJail(draft, playerId, dice);
  else rollToMove(draft, playerId, dice);
}

function rollToMove(draft: Draft, playerId: PlayerId, dice: [number, number]): void {
  const { state } = draft;
  const isDouble = dice[0] === dice[1];
  state.doublesCount = isDouble ? state.doublesCount + 1 : 0;
  draft.emit({ type: 'DICE_ROLLED', playerId, dice, purpose: 'MOVE', doublesCount: state.doublesCount });
  if (state.doublesCount >= state.ruleset.economy.doublesToJail) {
    sendToJail(draft, playerId, 'DOUBLES');
    return;
  }
  // Marcado antes de mover: se a casa levar à detenção, sendToJail cancela a jogada extra.
  state.extraRoll = isDouble;
  advance(draft, playerId, dice[0] + dice[1]);
}

/** A dupla que liberta também move o peão, mas nunca dá jogada extra. */
function rollInJail(draft: Draft, playerId: PlayerId, dice: [number, number]): void {
  draft.emit({ type: 'DICE_ROLLED', playerId, dice, purpose: 'JAIL', doublesCount: 0 });
  if (dice[0] === dice[1]) {
    release(draft, playerId, 'DOUBLES');
    advance(draft, playerId, dice[0] + dice[1]);
    return;
  }
  const player = getPlayer(draft.state, playerId);
  player.jailAttempts += 1;
  draft.emit({ type: 'JAIL_ROLL_FAILED', playerId, attempts: player.jailAttempts });
}

// --- Compra ----------------------------------------------------------------

export function checkBuy(state: GameView, playerId: PlayerId): Violation {
  const denied = checkTurn(state, playerId, 'WAITING_FOR_PURCHASE_DECISION');
  if (denied) return denied;
  return getPlayer(state, playerId).cash >= getTitle(state.pendingPurchase!).price
    ? null
    : new RuleError('INSUFFICIENT_FUNDS', 'Saldo insuficiente para comprar este título.');
}

export function buy(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  assertAllowed(checkBuy(state, playerId));
  const propertyId = state.pendingPurchase!;
  const { price } = getTitle(propertyId);
  draft.emit({ type: 'PROPERTY_BOUGHT', playerId, propertyId, price });
  draft.transfer(playerId, 'BANK', price, 'PURCHASE', propertyId);
  getProperty(state, propertyId).ownerId = playerId;
  getPlayer(state, playerId).stats.purchases += 1;
  state.pendingPurchase = null;
}

export function checkDeclinePurchase(state: GameView, playerId: PlayerId): Violation {
  return checkTurn(state, playerId, 'WAITING_FOR_PURCHASE_DECISION');
}

export function declinePurchase(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  assertAllowed(checkDeclinePurchase(state, playerId));
  const propertyId = state.pendingPurchase!;
  state.pendingPurchase = null;
  draft.emit({ type: 'PURCHASE_DECLINED', playerId, propertyId });
  if (state.ruleset.auctionOnDecline) startAuction(draft, propertyId);
}

// --- Passagem de turno -----------------------------------------------------

export function checkEndTurn(state: GameView, playerId: PlayerId): Violation {
  return checkTurn(state, playerId, 'PROPERTY_MANAGEMENT');
}

export function endTurn(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkEndTurn(draft.state, playerId));
  draft.state.turnEnding = true;
}

export function startTurn(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  state.currentPlayerId = playerId;
  state.turn += 1;
  state.dice = null;
  state.doublesCount = 0;
  state.hasRolled = false;
  state.extraRoll = false;
  state.turnEnding = false;
  state.pendingPurchase = null;
  state.openVisit = null;
  draft.emit({ type: 'TURN_STARTED', playerId, turn: state.turn });
  moveFestival(draft);
}

/**
 * Coração da máquina de estados. Depois de qualquer ação, decide em que fase a partida
 * repousa, sempre pela mesma ordem de prioridade. Só aqui e no fim de jogo `phase` é escrita.
 */
export function settle(draft: Draft): void {
  const { state } = draft;
  if (state.phase === 'GAME_OVER') return;
  if (activePlayers(state).length <= 1) return finishGame(draft, 'LAST_STANDING');
  if (isEndAgreed(state)) return finishByCount(draft, 'AGREEMENT');

  if (settleDebts(draft)) {
    state.phase = 'DEBT_RESOLUTION';
    return;
  }
  if (state.auction) {
    state.phase = 'AUCTION';
    return;
  }
  if (state.turnEnding || !isActive(state, state.currentPlayerId)) {
    startTurn(draft, activeOpponents(state, state.currentPlayerId)[0]!.id);
    if (hasReachedGoal(state, state.currentPlayerId)) return finishGame(draft, 'GOAL');
  }
  if (state.pendingPurchase) {
    state.phase = 'WAITING_FOR_PURCHASE_DECISION';
  } else if (state.hasRolled && !state.extraRoll) {
    state.phase = 'PROPERTY_MANAGEMENT';
  } else {
    state.phase = getPlayer(state, state.currentPlayerId).jailed ? 'JAIL_DECISION' : 'WAITING_FOR_ROLL';
  }
}
