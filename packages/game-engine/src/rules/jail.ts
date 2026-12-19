import type { GameView, JailReason, PlayerId, ReleaseMethod } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { getPlayer } from '../core/selectors';
import { JAIL_POSITION } from '../data/board';
import { getCard } from '../data/cards';
import { checkTurn } from './permissions';

/** Esgotadas as tentativas, só resta pagar a fiança (ou usar uma carta). */
export function mustPayBail(state: GameView, playerId: PlayerId): boolean {
  const player = getPlayer(state, playerId);
  return player.jailed && player.jailAttempts >= state.ruleset.economy.maxJailAttempts;
}

export function sendToJail(draft: Draft, playerId: PlayerId, reason: JailReason): void {
  const { state } = draft;
  const player = getPlayer(state, playerId);
  const from = player.position;
  player.position = JAIL_POSITION;
  player.jailed = true;
  player.jailAttempts = 0;
  player.stats.timesJailed += 1;
  state.extraRoll = false;
  state.turnEnding = true;
  draft.emit({ type: 'PLAYER_MOVED', playerId, from, to: JAIL_POSITION, mode: 'DIRECT' });
  draft.emit({ type: 'JAILED', playerId, reason });
}

export function release(draft: Draft, playerId: PlayerId, method: ReleaseMethod): void {
  const player = getPlayer(draft.state, playerId);
  player.jailed = false;
  player.jailAttempts = 0;
  draft.emit({ type: 'RELEASED', playerId, method });
}

/** Com as tentativas esgotadas a fiança é obrigatória: sem saldo, vira dívida a resolver. */
export function checkPayBail(state: GameView, playerId: PlayerId): Violation {
  const denied = checkTurn(state, playerId, 'JAIL_DECISION');
  if (denied) return denied;
  const affordable = getPlayer(state, playerId).cash >= state.ruleset.economy.bail;
  if (!affordable && !mustPayBail(state, playerId)) {
    return new RuleError('INSUFFICIENT_FUNDS', 'Saldo insuficiente para pagar a fiança.');
  }
  return null;
}

export function checkSpendJailPass(state: GameView, playerId: PlayerId): Violation {
  const denied = checkTurn(state, playerId, 'JAIL_DECISION');
  if (denied) return denied;
  return getPlayer(state, playerId).heldCards.length > 0
    ? null
    : new RuleError('NO_CARD', 'Você não tem carta de saída da detenção.');
}

export function spendJailPass(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkSpendJailPass(draft.state, playerId));
  const cardId = getPlayer(draft.state, playerId).heldCards.shift()!;
  draft.state.decks[getCard(cardId).deck].discard.push(cardId);
  release(draft, playerId, 'CARD');
}
