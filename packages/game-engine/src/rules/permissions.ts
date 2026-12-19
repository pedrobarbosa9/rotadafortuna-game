import type { GameView, Phase, PlayerId } from '@rota/shared';
import { RuleError, type Violation } from '../core/errors';

const INVEST_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  'WAITING_FOR_ROLL',
  'JAIL_DECISION',
  'PROPERTY_MANAGEMENT',
]);

export function checkTurn(state: GameView, playerId: PlayerId, ...phases: Phase[]): Violation {
  if (state.currentPlayerId !== playerId) {
    return new RuleError('NOT_YOUR_TURN', 'Ainda não é a sua vez.');
  }
  if (!phases.includes(state.phase)) {
    return new RuleError('WRONG_PHASE', 'Essa ação não está disponível neste momento do turno.');
  }
  return null;
}

/** Jogador que precisa decidir algo agora. No leilão a decisão é coletiva, por isso null. */
export function actingPlayerId(state: GameView): PlayerId | null {
  if (state.phase === 'GAME_OVER' || state.phase === 'AUCTION') return null;
  if (state.phase === 'DEBT_RESOLUTION') return state.debts[0]?.debtorId ?? null;
  return state.currentPlayerId;
}

/** Levantar dinheiro (vender construções, hipotecar): na própria vez ou devendo. */
export function checkCanRaiseFunds(state: GameView, playerId: PlayerId): Violation {
  return actingPlayerId(state) === playerId
    ? null
    : new RuleError('NOT_YOUR_TURN', 'Você só pode fazer isso na sua vez.');
}

/** Investir (construir, resgatar hipoteca): só na própria vez e sem decisão pendente. */
export function checkCanInvest(state: GameView, playerId: PlayerId): Violation {
  if (state.currentPlayerId !== playerId) {
    return new RuleError('NOT_YOUR_TURN', 'Você só pode fazer isso na sua vez.');
  }
  return INVEST_PHASES.has(state.phase)
    ? null
    : new RuleError('WRONG_PHASE', 'Resolva a decisão pendente antes de investir.');
}
