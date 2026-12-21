import type { GameActionType, GameState, Money, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { buildingSaleValue, getPlayer, mortgageValue, propertiesOf } from '../core/selectors';
import { createTimer } from '../core/timer';
import { GROUPS, LANDS } from '../data/titles';
import { checkLiquidateGroup, checkSellBuilding, liquidateGroup, sellBuilding } from './building';
import { payBail, payDebt, unpayableAmount } from './debt';
import { declareBankruptcy } from './elimination';
import { mustPayBail, spendJailPass } from './jail';
import { checkMortgage, mortgage } from './mortgage';
import { actingPlayerId } from './permissions';
import { declinePurchase, endTurn, roll, settle } from './turn';

/**
 * As decisões do turno, que renovam o prazo. Gestão e negociação ficam de fora de propósito: quem está na frente
 * seguraria o relógio da partida hipotecando um título por vez.
 */
const TURN_DECISIONS: ReadonlySet<GameActionType> = new Set<GameActionType>([
  'ROLL',
  'PAY_BAIL',
  'USE_JAIL_PASS',
  'BUY',
  'DECLINE_PURCHASE',
  'END_TURN',
  'PAY_DEBT',
  'DECLARE_BANKRUPTCY',
]);

/** Prazo cheio para quem precisa decidir agora. Sem relógio de partida, ninguém tem prazo. */
export function renewTurnTimer({ state, now }: Draft): void {
  const hasDeadline = state.clock !== null && actingPlayerId(state) !== null;
  state.turnTimer = hasDeadline ? createTimer(state.ruleset.economy.decisionMs, now) : null;
}

/** Depois de cada transição: renova se mudou quem decide, se o turno passou ou se uma decisão foi tomada. */
export function syncTurnTimer(draft: Draft, before: GameState, action?: GameActionType): void {
  const { state } = draft;
  const isSameWait = state.turn === before.turn && actingPlayerId(state) === actingPlayerId(before);
  const isDecision = action !== undefined && TURN_DECISIONS.has(action);
  if (!isSameWait || isDecision || state.turnTimer === null) renewTurnTimer(draft);
}

/**
 * O prazo acabou: conclui o turno pelo caminho obrigatório, sem gastar em nome da pessoa. Lança os dados que
 * faltam, recusa a compra, paga o que deve e encerra. Vai de uma vez até outra pessoa precisar decidir.
 */
export function concludeTurn(draft: Draft): void {
  const { state } = draft;
  const { turn } = state;
  const playerId = actingPlayerId(state);
  if (playerId === null) return;
  draft.emit({ type: 'TURN_TIMED_OUT', playerId });
  while (state.turn === turn && actingPlayerId(state) === playerId) {
    takeMandatoryStep(draft, playerId);
    settle(draft);
  }
}

function takeMandatoryStep(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  switch (state.phase) {
    case 'WAITING_FOR_ROLL':
      return roll(draft, playerId);
    case 'JAIL_DECISION':
      if (!mustPayBail(state, playerId)) return roll(draft, playerId);
      return getPlayer(state, playerId).heldCards.length > 0 ? spendJailPass(draft, playerId) : payBail(draft, playerId);
    case 'WAITING_FOR_PURCHASE_DECISION':
      return declinePurchase(draft, playerId);
    case 'DEBT_RESOLUTION':
      return workOffDebt(draft, playerId);
    default:
      return endTurn(draft, playerId);
  }
}

/** Um passo para quitar: paga, levanta parte do dinheiro ou, se nem vendendo tudo daria, declara a falência. */
function workOffDebt(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  const missing = state.debts[0]!.amount - getPlayer(state, playerId).cash;
  if (missing <= 0) return payDebt(draft, playerId);
  if (unpayableAmount(state, playerId) > 0) return declareBankruptcy(draft, playerId);

  const owned = propertiesOf(state, playerId);
  const toMortgage = leastThatCovers(
    owned.filter((id) => checkMortgage(state, playerId, id) === null),
    (id) => mortgageValue(state, id),
    missing,
  );
  if (toMortgage) return mortgage(draft, playerId, toMortgage);
  const saleValue = (id: PropertyId): Money => buildingSaleValue(state, LANDS.find((land) => land.id === id)!);
  const toSell = leastThatCovers(
    owned.filter((id) => checkSellBuilding(state, playerId, id) === null),
    saleValue,
    missing,
  );
  if (toSell) return sellBuilding(draft, playerId, toSell);
  // Só hotéis, e sem casas no banco para trocar por eles: resta vender um grupo inteiro.
  liquidateGroup(draft, playerId, GROUPS.find(({ id }) => checkLiquidateGroup(state, playerId, id) === null)!.id);
}

/** O mais barato que resolve sozinho. Se nenhum resolve, o mais caro, para perder o menor número de bens. */
function leastThatCovers(ids: PropertyId[], valueOf: (id: PropertyId) => Money, missing: Money): PropertyId | undefined {
  const ascending = [...ids].sort((a, b) => valueOf(a) - valueOf(b));
  return ascending.find((id) => valueOf(id) >= missing) ?? ascending.at(-1);
}
