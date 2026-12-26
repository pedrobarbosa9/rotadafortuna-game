import type { FestivalState, GameView, GroupId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { activePlayers } from '../core/selectors';
import { GROUPS } from '../data/titles';

/** Quantas vezes o aluguel de sempre se cobra no grupo em festa. */
export const FESTIVAL_RENT_MULTIPLIER = 2;
/** Dá para se preparar: quem mora ali joga ao menos duas vezes antes de a festa ir embora. */
export const FESTIVAL_ROUNDS = 2;

export const isInFestival = (state: Pick<GameView, 'festival'>, groupId: GroupId): boolean => state.festival?.groupId === groupId;

/** Conta mais um turno de festa ou, se ela acabou, sorteia para onde vai. Nunca fica no mesmo grupo duas vezes seguidas. */
export function moveFestival(draft: Draft): void {
  const { state } = draft;
  // Sem sorteio nenhum: as partidas de antes desta regra precisam gastar os mesmos números no replay.
  if (!state.ruleset.festival) return;
  if (state.festival && state.festival.turnsLeft > 1) {
    state.festival.turnsLeft -= 1;
    return;
  }
  const next = GROUPS.filter(({ id }) => !isInFestival(state, id));
  const festival: FestivalState = {
    groupId: next[draft.rng.int(next.length)]!.id,
    turnsLeft: FESTIVAL_ROUNDS * activePlayers(state).length,
  };
  state.festival = festival;
  draft.emit({ type: 'FESTIVAL_STARTED', groupId: festival.groupId, turns: festival.turnsLeft });
}
