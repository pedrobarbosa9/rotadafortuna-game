import { rankPlayers } from '@rota/game-engine';
import { formatMoney, type GameView, type PlayerId } from '@rota/shared';

/** Em que lugar a pessoa ficaria se a partida acabasse agora, com a conta que o servidor fará. */
export function standingText(game: GameView, myId: PlayerId): string {
  const standings = rankPlayers(game);
  const { place, netWorth } = standings.find(({ playerId }) => playerId === myId)!;
  return `Você está em ${place}º de ${standings.length}, com ${formatMoney(netWorth)}.`;
}

/** Se a proposta de encerrar espera a resposta desta pessoa. */
export const awaitsMyVote = ({ ending, players }: GameView, myId: PlayerId): boolean =>
  ending !== null && players[myId]?.status === 'ACTIVE' && !ending.votes.includes(myId);
