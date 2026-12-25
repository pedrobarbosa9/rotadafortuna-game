import type { GameView, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { buildsAsGroup, getPlayer, getProperty, isBlockedByBuildings, mortgageValue, redeemCost } from '../core/selectors';
import { checkCanInvest, checkCanRaiseFunds } from './permissions';

function checkOwnership(state: GameView, playerId: PlayerId, propertyId: PropertyId): Violation {
  return getProperty(state, propertyId).ownerId === playerId
    ? null
    : new RuleError('NOT_OWNER', 'Esse título não é seu.');
}

export function checkMortgage(state: GameView, playerId: PlayerId, propertyId: PropertyId): Violation {
  const denied = checkOwnership(state, playerId, propertyId) ?? checkCanRaiseFunds(state, playerId);
  if (denied) return denied;
  if (getProperty(state, propertyId).mortgaged) {
    return new RuleError('MORTGAGED', 'Esse título já está hipotecado.');
  }
  if (isBlockedByBuildings(state, propertyId)) {
    return new RuleError('HAS_BUILDINGS', `Venda as construções ${buildsAsGroup(state) ? 'do grupo' : 'do terreno'} antes de hipotecar.`);
  }
  return null;
}

export function checkRedeem(state: GameView, playerId: PlayerId, propertyId: PropertyId): Violation {
  const denied = checkOwnership(state, playerId, propertyId) ?? checkCanInvest(state, playerId);
  if (denied) return denied;
  if (!getProperty(state, propertyId).mortgaged) {
    return new RuleError('NOT_MORTGAGED', 'Esse título não está hipotecado.');
  }
  if (getPlayer(state, playerId).cash < redeemCost(state, propertyId)) {
    return new RuleError('INSUFFICIENT_FUNDS', 'Saldo insuficiente para resgatar a hipoteca.');
  }
  return null;
}

export function mortgage(draft: Draft, playerId: PlayerId, propertyId: PropertyId): void {
  assertAllowed(checkMortgage(draft.state, playerId, propertyId));
  getProperty(draft.state, propertyId).mortgaged = true;
  draft.emit({ type: 'MORTGAGED', playerId, propertyId });
  draft.transfer('BANK', playerId, mortgageValue(draft.state, propertyId), 'MORTGAGE', propertyId);
}

export function redeem(draft: Draft, playerId: PlayerId, propertyId: PropertyId): void {
  assertAllowed(checkRedeem(draft.state, playerId, propertyId));
  draft.emit({ type: 'REDEEMED', playerId, propertyId });
  draft.transfer(playerId, 'BANK', redeemCost(draft.state, propertyId), 'REDEEM', propertyId);
  getProperty(draft.state, propertyId).mortgaged = false;
}
