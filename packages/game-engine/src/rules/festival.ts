import type { GameView, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { getProperty, propertiesOf } from '../core/selectors';
import { findTitle } from '../data/titles';

/** Quantas vezes o aluguel de sempre se cobra no título em festa. */
export const FESTIVAL_RENT_MULTIPLIER = 2;

export const isInFestival = (state: Pick<GameView, 'festival'>, propertyId: PropertyId): boolean => state.festival === propertyId;

/** Para onde uma pessoa pode levar a festa: hipotecado não cobra aluguel, e o dobro de nada é nada. */
export const festivalPlaces = (state: GameView, playerId: PlayerId): PropertyId[] =>
  propertiesOf(state, playerId).filter((id) => !getProperty(state, id).mortgaged && !isInFestival(state, id));

/** Parar na Praça Livre abre a escolha, se há onde dar a festa. Ela fecha no próximo lançamento ou no fim do turno. */
export function openFestival(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  state.openFestival = state.ruleset.festival && festivalPlaces(state, playerId).length > 0;
}

export function checkStartFestival(state: GameView, playerId: PlayerId, propertyId: PropertyId): Violation {
  if (!state.openFestival || state.currentPlayerId !== playerId) {
    return new RuleError('WRONG_PHASE', 'Só dá para dar uma festa ao parar na Praça Livre, antes de lançar de novo ou encerrar o turno.');
  }
  if (!findTitle(propertyId)) return new RuleError('UNKNOWN_PROPERTY', 'Esse título não existe.');
  const { ownerId, mortgaged } = getProperty(state, propertyId);
  if (ownerId !== playerId) return new RuleError('NOT_OWNER', 'A festa tem de ser em um título seu.');
  if (isInFestival(state, propertyId)) return new RuleError('ALREADY_FESTIVE', 'A festa já está nesse título. Escolha outro, ou siga o jogo para deixá-la onde está.');
  if (mortgaged) return new RuleError('MORTGAGED', 'Um título hipotecado não cobra aluguel. Escolha outro para a festa.');
  return null;
}

/**
 * Uma festa por vez, sem prazo: ela fica no título até alguém parar na praça e levá-la para outro. Com três rodadas de
 * duração, a maioria acabava sem ninguém aparecer: docs/ECONOMY.md.
 */
export function startFestival(draft: Draft, playerId: PlayerId, propertyId: PropertyId): void {
  const { state } = draft;
  assertAllowed(checkStartFestival(state, playerId, propertyId));
  state.openFestival = false;
  state.festival = propertyId;
  draft.emit({ type: 'PARTY_STARTED', playerId, propertyId });
}

/** A festa segue o título para um dono novo. De volta ao banco, não há quem receba. */
export function pruneFestival({ state }: Draft): void {
  if (state.festival && getProperty(state, state.festival).ownerId === null) state.festival = null;
}
