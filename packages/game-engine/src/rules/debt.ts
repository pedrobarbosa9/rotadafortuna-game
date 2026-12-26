import type { Debt, GameView, Money, PlayerId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { getPlayer, liquidationValue } from '../core/selectors';
import { checkPayBail, release } from './jail';

type NewDebt = Omit<Debt, 'id' | 'awaitingDebtor'>;

/** Toda cobrança obrigatória passa pela fila de dívidas, quitada na hora quando há saldo. */
export function pushDebt(draft: Draft, debt: NewDebt): void {
  draft.state.debts.push({ ...debt, id: draft.nextId('d'), awaitingDebtor: false });
}

export function payBail(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkPayBail(draft.state, playerId));
  pushDebt(draft, {
    debtorId: playerId,
    creditorId: 'BANK',
    amount: draft.state.ruleset.economy.bail,
    reason: 'BAIL',
    onPaid: 'RELEASE_FROM_JAIL',
  });
}

function payFirstDebt(draft: Draft): void {
  const { state } = draft;
  const debt = state.debts[0]!;
  draft.transfer(debt.debtorId, debt.creditorId, debt.amount, debt.reason, debt.propertyId, debt.inFestival);
  // O que se deve ao banco por obrigação é sempre imposto, carta ou fiança. É isso que o prêmio da Praça Livre junta.
  if (debt.creditorId === 'BANK' && state.ruleset.squarePrize) state.bank.squarePrize += debt.amount;
  if (debt.reason === 'RENT' && debt.creditorId !== 'BANK') {
    getPlayer(state, debt.debtorId).stats.rentPaid += debt.amount;
    getPlayer(state, debt.creditorId).stats.rentReceived += debt.amount;
  }
  state.debts.shift();
  if (debt.onPaid === 'RELEASE_FROM_JAIL') release(draft, debt.debtorId, 'BAIL');
}

/** Quita, em ordem, o que o saldo cobre. Devolve true se parou em uma dívida que exige ação do devedor. */
export function settleDebts(draft: Draft): boolean {
  const { state } = draft;
  while (state.debts.length > 0) {
    // Quem sai da partida leva junto as dívidas dele e as que tinha a receber: aqui os dois lados ainda jogam.
    const debt = state.debts[0]!;
    if (debt.awaitingDebtor) return true;
    if (getPlayer(state, debt.debtorId).cash < debt.amount) {
      debt.awaitingDebtor = true;
      draft.emit({ type: 'DEBT_PENDING', debt });
      return true;
    }
    payFirstDebt(draft);
  }
  return false;
}

export function checkIsDebtor(state: GameView, playerId: PlayerId): Violation {
  return state.phase === 'DEBT_RESOLUTION' && state.debts[0]?.debtorId === playerId
    ? null
    : new RuleError('WRONG_PHASE', 'Você não tem dívida pendente.');
}

export function checkPayDebt(state: GameView, playerId: PlayerId): Violation {
  const denied = checkIsDebtor(state, playerId);
  if (denied) return denied;
  return getPlayer(state, playerId).cash >= state.debts[0]!.amount
    ? null
    : new RuleError('INSUFFICIENT_FUNDS', 'O saldo ainda não cobre a dívida.');
}

export function payDebt(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkPayDebt(draft.state, playerId));
  payFirstDebt(draft);
}

/** Quanto falta para a dívida mesmo vendendo construções e hipotecando tudo (0 = dá para pagar). */
export function unpayableAmount(state: GameView, playerId: PlayerId): Money {
  const debt = state.debts[0];
  if (!debt || debt.debtorId !== playerId) return 0;
  const reachable = getPlayer(state, playerId).cash + liquidationValue(state, playerId);
  return Math.max(0, debt.amount - reachable);
}

export function checkBankruptcy(state: GameView, playerId: PlayerId): Violation {
  const denied = checkIsDebtor(state, playerId);
  if (denied) return denied;
  return unpayableAmount(state, playerId) > 0
    ? null
    : new RuleError('CAN_STILL_PAY', 'Você ainda consegue pagar vendendo construções ou hipotecando títulos.');
}
