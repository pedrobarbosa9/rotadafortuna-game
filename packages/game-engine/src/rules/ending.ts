import type { GameView, PlayerId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { activePlayers } from '../core/selectors';

/** Quantos turnos faltam para poder propor de novo. Uma volta completa: insistir a cada jogada cansaria a mesa. */
function turnsUntilNextProposal(state: GameView): number {
  return state.endRefusedTurn === null ? 0 : Math.max(0, state.endRefusedTurn + activePlayers(state).length - state.turn);
}

export function checkProposeEnd(state: GameView): Violation {
  if (state.ending) return new RuleError('INVALID_PROPOSAL', 'Já há uma proposta de encerrar a partida. Responda a ela.');
  const turns = turnsUntilNextProposal(state);
  if (turns === 0) return null;
  const wait = turns === 1 ? 'no próximo turno' : `daqui a ${turns} turnos`;
  return new RuleError('INVALID_PROPOSAL', `A mesa acabou de decidir continuar. Dá para propor de novo ${wait}.`);
}

export function checkAnswerEnd(state: GameView, playerId: PlayerId, proposalId: string, agrees: boolean): Violation {
  if (state.ending?.id !== proposalId) return new RuleError('INVALID_PROPOSAL', 'Essa proposta de encerrar não vale mais.');
  if (agrees && state.ending.votes.includes(playerId)) {
    return new RuleError('INVALID_PROPOSAL', 'Você já concordou. Falta o resto da mesa.');
  }
  return null;
}

export function proposeEnd(draft: Draft, playerId: PlayerId): void {
  assertAllowed(checkProposeEnd(draft.state));
  draft.state.ending = { id: draft.nextId('e'), votes: [playerId] };
  draft.emit({ type: 'END_PROPOSED', playerId });
}

/** Basta uma pessoa querer continuar. Quem já concordou também pode voltar atrás enquanto falta alguém. */
export function answerEnd(draft: Draft, playerId: PlayerId, proposalId: string, agrees: boolean): void {
  const { state } = draft;
  assertAllowed(checkAnswerEnd(state, playerId, proposalId, agrees));
  draft.emit({ type: 'END_ANSWERED', playerId, agrees });
  if (agrees) {
    state.ending!.votes.push(playerId);
    return;
  }
  state.ending = null;
  state.endRefusedTurn = state.turn;
}

/** Quem saiu da partida não decide mais nada. Se era o único a favor, a proposta sai junto. */
export function removeVoter({ state }: Draft, playerId: PlayerId): void {
  if (!state.ending) return;
  const votes = state.ending.votes.filter((id) => id !== playerId);
  state.ending = votes.length > 0 ? { ...state.ending, votes } : null;
}

export const isEndAgreed = (state: GameView): boolean =>
  state.ending !== null && activePlayers(state).every(({ id }) => state.ending!.votes.includes(id));
