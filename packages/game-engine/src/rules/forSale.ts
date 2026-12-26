import type { GameState, GameView, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { buildsAsGroup, getProperty, isBlockedByBuildings } from '../core/selectors';
import { findTitle } from '../data/titles';
import { checkCanTrade } from './trade';

/**
 * A placa "Vende-se" diz à mesa que o dono ouve propostas por um título. É um aviso, e não um compromisso: não tem preço,
 * não obriga a aceitar nada e não muda regra nenhuma.
 */
export const isForSale = (state: Pick<GameView, 'forSale'>, propertyId: PropertyId): boolean => state.forSale.includes(propertyId);

export function checkSetForSale(state: GameView, playerId: PlayerId, propertyId: PropertyId, isOn: boolean): Violation {
  const denied = checkCanTrade(state, playerId);
  if (denied) return denied;
  if (!findTitle(propertyId)) return new RuleError('UNKNOWN_PROPERTY', 'Esse título não existe.');
  if (getProperty(state, propertyId).ownerId !== playerId) return new RuleError('NOT_OWNER', 'Esse título não é seu.');
  if (isForSale(state, propertyId) === isOn) {
    return new RuleError('INVALID_TRADE', isOn ? 'Esse título já está com a placa.' : 'Esse título não está com a placa.');
  }
  // A placa em algo que não pode mudar de mãos só chamaria propostas impossíveis.
  if (isOn && isBlockedByBuildings(state, propertyId)) {
    return new RuleError('HAS_BUILDINGS', `Venda as construções ${buildsAsGroup(state) ? 'do grupo' : 'do terreno'} antes de pôr a placa.`);
  }
  return null;
}

export function setForSale(draft: Draft, playerId: PlayerId, propertyId: PropertyId, isOn: boolean): void {
  const { state } = draft;
  assertAllowed(checkSetForSale(state, playerId, propertyId, isOn));
  if (!isOn) {
    state.forSale = state.forSale.filter((id) => id !== propertyId);
    return;
  }
  state.forSale.push(propertyId);
  draft.emit({ type: 'PUT_UP_FOR_SALE', playerId, propertyId });
}

/** A placa é do dono, e cai com ele: ou quando o título ganha construções e deixa de poder ser negociado. */
export function pruneSigns(draft: Draft, before: GameState): void {
  const { state } = draft;
  state.forSale = state.forSale.filter(
    (id) => getProperty(state, id).ownerId === getProperty(before, id).ownerId && !isBlockedByBuildings(state, id),
  );
}
