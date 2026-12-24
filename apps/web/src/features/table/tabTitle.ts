import { actingPlayerId, contenders } from '@rota/game-engine';
import { BRAND, type GameView, type PlayerId } from '@rota/shared';

/** O título da aba, para quem deixou a partida em outra: só chama quando há algo para a pessoa fazer. */
export function tabTitle(game: GameView, myId: PlayerId): string {
  const call = callFor(game, myId);
  return call ? `${call} ${BRAND.name}` : BRAND.name;
}

function callFor(game: GameView, myId: PlayerId): string | null {
  if (actingPlayerId(game) === myId) return 'Sua vez!';
  if (game.auction) {
    // Some para quem fez o maior lance e volta quando alguém o cobre. As propostas esperam o leilão acabar.
    const canBid = contenders(game).includes(myId) && game.auction.highestBid?.playerId !== myId;
    return canBid ? 'Leilão!' : null;
  }
  return game.trades.some(({ toId }) => toId === myId) ? 'Proposta para você!' : null;
}
