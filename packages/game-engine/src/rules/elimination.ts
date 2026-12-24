import type { Party, PlayerId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { assertAllowed } from '../core/errors';
import { getPlayer, getProperty, ownsGroup, propertiesOf } from '../core/selectors';
import { getCard } from '../data/cards';
import { GROUPS } from '../data/titles';
import { removeBidder } from './auction';
import { demolishGroup } from './building';
import { checkBankruptcy } from './debt';
import { removeVoter } from './ending';

/**
 * Retira um jogador da partida. As construções voltam ao banco pelo valor de venda e o que
 * sobra vai inteiro para o credor. Se o credor é o banco, os títulos voltam livres ao tabuleiro.
 */
function eliminate(draft: Draft, playerId: PlayerId, status: 'BANKRUPT' | 'ABANDONED', creditorId: Party): void {
  const { state } = draft;
  const player = getPlayer(state, playerId);
  const propertyIds = propertiesOf(state, playerId);
  const cardIds = [...player.heldCards];
  // Só há construções em grupos completos, então basta olhar para eles.
  const buildingsValue = GROUPS.filter((group) => ownsGroup(state, playerId, group.id)).reduce(
    (total, group) => total + demolishGroup(draft, group.id),
    0,
  );

  draft.emit({
    type: 'PLAYER_ELIMINATED',
    playerId,
    status,
    creditorId,
    cash: player.cash,
    propertyIds,
    buildingsValue,
    cardIds,
  });

  if (creditorId === 'BANK') {
    for (const id of propertyIds) Object.assign(getProperty(state, id), { ownerId: null, mortgaged: false });
    for (const id of cardIds) state.decks[getCard(id).deck].discard.push(id);
  } else {
    draft.transfer('BANK', playerId, buildingsValue, 'BUILDING_SALE');
    for (const id of propertyIds) getProperty(state, id).ownerId = creditorId;
    getPlayer(state, creditorId).heldCards.push(...cardIds);
  }
  draft.transfer(playerId, creditorId, player.cash, 'BANKRUPTCY');

  state.eliminations += 1;
  Object.assign(player, {
    heldCards: [],
    status,
    eliminationOrder: state.eliminations,
    jailed: false,
    jailAttempts: 0,
  });

  state.debts = state.debts.filter((debt) => debt.debtorId !== playerId && debt.creditorId !== playerId);
  if (state.currentPlayerId === playerId) {
    state.pendingPurchase = null;
    state.extraRoll = false;
  }
  removeBidder(draft, playerId);
  removeVoter(draft, playerId);
}

export function declareBankruptcy(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkBankruptcy(draft.state, playerId));
  eliminate(draft, playerId, 'BANKRUPT', draft.state.debts[0]!.creditorId);
}

/** Saída voluntária ou ausência prolongada. Uma dívida pendente ainda é honrada com o patrimônio. */
export function abandon(draft: Draft, playerId: PlayerId): void {
  const debt = draft.state.debts.find((item) => item.debtorId === playerId);
  eliminate(draft, playerId, 'ABANDONED', debt?.creditorId ?? 'BANK');
}
