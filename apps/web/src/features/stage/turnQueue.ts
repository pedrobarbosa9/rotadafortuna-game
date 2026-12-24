import { activeOpponents } from '@rota/game-engine';
import type { GameView, PlayerId } from '@rota/shared';

/** Quanto falta para a vez de quem espera. Null para quem não joga mais. Uma dupla repete a vez, mas não muda a ordem. */
export function turnQueueText(game: GameView, myId: PlayerId): string | null {
  if (game.players[myId]?.status !== 'ACTIVE') return null;
  // Na própria vez, dá para esperar por uma dívida de outra pessoa.
  if (game.currentPlayerId === myId) return 'Depois disso, a vez volta para você.';
  const turns = activeOpponents(game, game.currentPlayerId).findIndex(({ id }) => id === myId) + 1;
  return turns === 1 ? 'A próxima vez é sua.' : `Sua vez chega em ${turns} turnos.`;
}
