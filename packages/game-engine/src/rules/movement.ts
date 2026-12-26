import type { DeckId, EventCard, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { shuffle } from '../core/rng';
import { activeOpponents, buildingTotals, getPlayer, getProperty } from '../core/selectors';
import { BOARD_SIZE, getSpace, nextCompanyPosition } from '../data/board';
import { getCard } from '../data/cards';
import { getTitle } from '../data/titles';
import { pushDebt } from './debt';
import { sendToJail } from './jail';
import { isInFestival } from './festival';
import { rentFor } from './rent';

/** Avança no sentido horário, pagando o salário ao completar a volta, e resolve a casa. */
export function advance(draft: Draft, playerId: PlayerId, steps: number): void {
  const player = getPlayer(draft.state, playerId);
  const from = player.position;
  const to = (from + steps) % BOARD_SIZE;
  player.position = to;
  draft.emit({ type: 'PLAYER_MOVED', playerId, from, to, mode: 'FORWARD' });
  if (from + steps >= BOARD_SIZE) {
    player.stats.laps += 1;
    draft.transfer('BANK', playerId, draft.state.ruleset.economy.salary, 'SALARY');
  }
  resolveSpace(draft, playerId);
}

function advanceTo(draft: Draft, playerId: PlayerId, position: number): void {
  const { position: from } = getPlayer(draft.state, playerId);
  // Já estando no destino, a carta manda dar a volta completa.
  const steps = (position - from + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE;
  advance(draft, playerId, steps);
}

/** Recuar nunca paga salário, mesmo que o peão cruze ou pare no Início. */
function moveBack(draft: Draft, playerId: PlayerId, steps: number): void {
  const player = getPlayer(draft.state, playerId);
  const from = player.position;
  const to = (from - steps + BOARD_SIZE) % BOARD_SIZE;
  player.position = to;
  draft.emit({ type: 'PLAYER_MOVED', playerId, from, to, mode: 'BACKWARD' });
  resolveSpace(draft, playerId);
}

function resolveSpace(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  const { economy } = state.ruleset;
  const space = getSpace(getPlayer(state, playerId).position);
  switch (space.kind) {
    case 'START':
    case 'JAIL':
      return;
    case 'FREE':
      return collectSquarePrize(draft, playerId);
    case 'GO_TO_JAIL':
      return sendToJail(draft, playerId, 'SPACE');
    case 'TAX':
      return pushDebt(draft, { debtorId: playerId, creditorId: 'BANK', amount: economy.taxAmount, reason: 'TAX' });
    case 'BONUS':
      return draft.transfer('BANK', playerId, economy.bonusAmount, 'BONUS');
    case 'EVENT':
      return drawCard(draft, playerId, space.deck);
    case 'LAND':
    case 'COMPANY':
      return visitProperty(draft, playerId, space.propertyId);
  }
}

/** Na mesa sem prêmio ele é sempre zero, e nada acontece. */
function collectSquarePrize(draft: Draft, playerId: PlayerId): void {
  const { bank } = draft.state;
  const amount = bank.squarePrize;
  bank.squarePrize = 0;
  draft.transfer('BANK', playerId, amount, 'SQUARE_PRIZE');
}

function visitProperty(draft: Draft, playerId: PlayerId, propertyId: PropertyId): void {
  const { state } = draft;
  const { ownerId, mortgaged } = getProperty(state, propertyId);
  if (!ownerId) {
    state.pendingPurchase = propertyId;
    return;
  }
  if (ownerId === playerId) {
    if (state.ruleset.buildRule === 'ON_VISIT' && getTitle(propertyId).kind === 'LAND') state.openVisit = propertyId;
    return;
  }
  if (mortgaged) {
    draft.emit({ type: 'RENT_SKIPPED', playerId, ownerId, propertyId });
    return;
  }
  const diceSum = state.dice ? state.dice[0] + state.dice[1] : 0;
  const amount = rentFor(state, propertyId, diceSum);
  const title = getTitle(propertyId);
  const inFestival = title.kind === 'LAND' && isInFestival(state, title.groupId);
  pushDebt(draft, { debtorId: playerId, creditorId: ownerId, amount, reason: 'RENT', propertyId, ...(inFestival ? { inFestival } : {}) });
}

function drawCard(draft: Draft, playerId: PlayerId, deckId: DeckId): void {
  const deck = draft.state.decks[deckId];
  if (deck.draw.length === 0) {
    deck.draw = shuffle(deck.discard, draft.rng);
    deck.discard = [];
  }
  const cardId = deck.draw.shift();
  if (!cardId) throw new Error(`Baralho vazio: ${deckId}`);
  const card = getCard(cardId);
  draft.emit({ type: 'CARD_DRAWN', playerId, cardId });
  if (card.keepable) getPlayer(draft.state, playerId).heldCards.push(cardId);
  else deck.discard.push(cardId);
  applyCardEffect(draft, playerId, card);
}

function applyCardEffect(draft: Draft, playerId: PlayerId, { effect }: EventCard): void {
  const { state } = draft;
  switch (effect.type) {
    case 'RECEIVE':
      return draft.transfer('BANK', playerId, effect.amount, 'CARD');
    case 'PAY':
      return pushDebt(draft, { debtorId: playerId, creditorId: 'BANK', amount: effect.amount, reason: 'CARD' });
    case 'COLLECT_FROM_EACH':
      for (const { id } of activeOpponents(state, playerId)) {
        pushDebt(draft, { debtorId: id, creditorId: playerId, amount: effect.amount, reason: 'CARD' });
      }
      return;
    case 'PAY_EACH':
      for (const { id } of activeOpponents(state, playerId)) {
        pushDebt(draft, { debtorId: playerId, creditorId: id, amount: effect.amount, reason: 'CARD' });
      }
      return;
    case 'ADVANCE_TO':
      return advanceTo(draft, playerId, effect.position);
    case 'ADVANCE_TO_NEAREST_COMPANY':
      return advanceTo(draft, playerId, nextCompanyPosition(getPlayer(state, playerId).position));
    case 'MOVE_BACK':
      return moveBack(draft, playerId, effect.steps);
    case 'REPAIRS': {
      const { houses, hotels } = buildingTotals(state, playerId);
      const amount = houses * effect.perHouse + hotels * effect.perHotel;
      if (amount > 0) pushDebt(draft, { debtorId: playerId, creditorId: 'BANK', amount, reason: 'CARD' });
      return;
    }
    case 'GO_TO_JAIL':
      return sendToJail(draft, playerId, 'CARD');
    case 'JAIL_PASS':
      return;
  }
}
