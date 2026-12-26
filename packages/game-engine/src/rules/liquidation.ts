import type { GameEvent, GameState, GameView, Money, PlayerId, PropertyId } from '@rota/shared';
import { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { buildingSaleValue, getPlayer, mortgageValue, propertiesOf } from '../core/selectors';
import { GROUPS, LANDS } from '../data/titles';
import { checkLiquidateGroup, checkSellBuilding, liquidateGroup, sellBuilding } from './building';
import { checkIsDebtor, payDebt, settleDebts, unpayableAmount } from './debt';
import { declareBankruptcy } from './elimination';
import { checkMortgage, mortgage } from './mortgage';

/**
 * Um passo para quitar no lugar de quem não decidiu: paga, levanta parte do dinheiro ou, se nem vendendo tudo
 * daria, declara a falência.
 */
export function workOffDebt(draft: Draft, playerId: PlayerId): void {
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

export function checkRaiseAndPay(state: GameView, playerId: PlayerId): Violation {
  const denied = checkIsDebtor(state, playerId);
  if (denied) return denied;
  return unpayableAmount(state, playerId) > 0
    ? new RuleError('CANNOT_PAY', 'Nem vendendo e hipotecando tudo o dinheiro chega. Negocie ou declare falência.')
    : null;
}

/** O mesmo caminho de quando o prazo acaba, a pedido da pessoa: resolve só a dívida que está na mesa. */
export function raiseAndPay(draft: Draft, playerId: PlayerId): void {
  const { state } = draft;
  assertAllowed(checkRaiseAndPay(state, playerId));
  const { id } = state.debts[0]!;
  while (state.debts[0]?.id === id) workOffDebt(draft, playerId);
}

/** O que `RAISE_AND_PAY` faria agora, pelos mesmos passos, para a pessoa ver antes de confirmar. Vazio se não puder. */
export function previewRaise(state: GameView, playerId: PlayerId): GameEvent[] {
  if (checkRaiseAndPay(state, playerId)) return [];
  const noDraws = { int: () => { throw new Error('Pagar uma dívida não sorteia nada.'); } };
  // Os baralhos faltam na visão de quem joga, e nada aqui os usa.
  const draft = new Draft(state as GameState, { rng: noDraws, now: 0 });
  raiseAndPay(draft, playerId);
  return draft.events;
}

/** Todas as dívidas abertas, na ordem, até não sobrar nenhuma. */
export function workOffAllDebts(draft: Draft): void {
  while (settleDebts(draft)) workOffDebt(draft, draft.state.debts[0]!.debtorId);
}

/** O mais barato que resolve sozinho. Se nenhum resolve, o mais caro, para perder o menor número de bens. */
function leastThatCovers(ids: PropertyId[], valueOf: (id: PropertyId) => Money, missing: Money): PropertyId | undefined {
  const ascending = [...ids].sort((a, b) => valueOf(a) - valueOf(b));
  return ascending.find((id) => valueOf(id) >= missing) ?? ascending.at(-1);
}
