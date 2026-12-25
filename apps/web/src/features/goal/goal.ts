import { activePlayers, hasReachedGoal, netWorth } from '@rota/game-engine';
import { formatMoney, type GameView, type PlayerId } from '@rota/shared';

/** Quanto da meta a pessoa já tem, em porcentagem. Para baixo: 100 é só quem chegou. Nulo sem meta, fora do jogo ou depois do fim. */
export function goalProgress(game: GameView, playerId: PlayerId): number | null {
  if (game.worthGoal === null || game.phase === 'GAME_OVER' || game.players[playerId]?.status !== 'ACTIVE') return null;
  return Math.min(100, Math.floor((netWorth(game, playerId) / game.worthGoal) * 100));
}

/** Quem vence se nada mudar até a próxima vez. */
export const playersAtGoal = (game: GameView): PlayerId[] =>
  activePlayers(game)
    .filter(({ id }) => hasReachedGoal(game, id))
    .map(({ id }) => id);

/** Quem chegou e quem deixou a meta desde a última olhada. A mesa tem só até a próxima vez dessa pessoa para reagir. */
export function goalNews(before: readonly PlayerId[], game: GameView, myId: PlayerId): string[] {
  const now = playersAtGoal(game);
  const nameOf = (id: PlayerId): string => game.players[id]!.name;
  return [
    ...now
      .filter((id) => !before.includes(id))
      .map((id) =>
        id === myId
          ? `Você chegou à meta de ${formatMoney(game.worthGoal!)}! Vence se começar a próxima vez com ela.`
          : `${nameOf(id)} chegou à meta! Vence se começar a próxima vez com ela.`,
      ),
    ...before
      .filter((id) => !now.includes(id) && game.players[id]!.status === 'ACTIVE')
      .map((id) => (id === myId ? 'Você não está mais na meta.' : `${nameOf(id)} não está mais na meta.`)),
  ];
}
