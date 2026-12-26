import type { GameActionType, GameState, PlayerId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { getPlayer } from '../core/selectors';
import { createTimer, timeLeft } from '../core/timer';
import { payBail } from './debt';
import { mustPayBail, spendJailPass } from './jail';
import { workOffDebt } from './liquidation';
import { actingPlayerId } from './permissions';
import { declinePurchase, endTurn, roll, settle } from './turn';

/**
 * Quanto sobra, no mínimo, para cada decisão depois da primeira do turno. Não fica nos parâmetros da partida para
 * valer também nas que já estão em andamento.
 */
export const MIN_DECISION_MS = 30_000;

/**
 * As decisões do turno, que garantem o tempo mínimo para a seguinte. Gestão e negociação ficam de fora de propósito:
 * quem está na frente seguraria o relógio da partida hipotecando um título por vez.
 */
const TURN_DECISIONS: ReadonlySet<GameActionType> = new Set<GameActionType>([
  'ROLL',
  'PAY_BAIL',
  'USE_JAIL_PASS',
  'BUY',
  'DECLINE_PURCHASE',
  'END_TURN',
  'PAY_DEBT',
  'RAISE_AND_PAY',
  'DECLARE_BANKRUPTCY',
]);

/** Prazo cheio para quem precisa decidir agora. Sem relógio de partida, ninguém tem prazo. */
export function renewTurnTimer({ state, now }: Draft, durationMs = state.ruleset.economy.decisionMs): void {
  const hasDeadline = state.clock !== null && actingPlayerId(state) !== null;
  state.turnTimer = hasDeadline ? createTimer(durationMs, now) : null;
}

/**
 * Depois de cada transição. O prazo é cheio quando o turno passa ou outra pessoa precisa decidir. As decisões
 * seguintes da mesma pessoa usam o que sobrou, com um mínimo: um prazo cheio para cada uma deixaria quem lidera
 * segurar a vez por vários minutos.
 */
export function syncTurnTimer(draft: Draft, before: GameState, action?: GameActionType): void {
  const { state, now } = draft;
  const isSameTurn = state.turn === before.turn;
  // O leilão foi pedido por quem está na vez: não pode ser um jeito de ganhar um prazo novo.
  if (isSameTurn && before.phase === 'AUCTION') return renewTurnTimer(draft, MIN_DECISION_MS);
  if (!isSameTurn || actingPlayerId(state) !== actingPlayerId(before) || !state.turnTimer) return renewTurnTimer(draft);
  if (action && TURN_DECISIONS.has(action)) {
    renewTurnTimer(draft, Math.max(MIN_DECISION_MS, timeLeft(state.turnTimer, now)));
  }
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
