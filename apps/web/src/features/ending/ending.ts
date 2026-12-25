import { activePlayers, rankPlayers } from '@rota/game-engine';
import { formatMoney, type GameView, type PlayerId, type RoomPlayerView } from '@rota/shared';

/** Em que lugar a pessoa ficaria se a partida acabasse agora, com a conta que o servidor fará. */
export function standingText(game: GameView, myId: PlayerId): string {
  const standings = rankPlayers(game);
  const { place, netWorth } = standings.find(({ playerId }) => playerId === myId)!;
  return `Você está em ${place}º de ${standings.length}, com ${formatMoney(netWorth)}.`;
}

/** Quem já saiu e ainda está na sala não precisa assistir a bots até a última falência. Um lugar emprestado a um bot não conta. */
export const onlyBotsRemain = (game: GameView, myId: PlayerId, seats: readonly RoomPlayerView[] | undefined): boolean =>
  game.phase !== 'GAME_OVER' &&
  game.players[myId] !== undefined &&
  activePlayers(game).every(({ id }) => seats?.find((seat) => seat.id === id)?.isBot === true);

/** Se a proposta de encerrar espera a resposta desta pessoa. */
export const awaitsMyVote = ({ ending, players }: GameView, myId: PlayerId): boolean =>
  ending !== null && players[myId]?.status === 'ACTIVE' && !ending.votes.includes(myId);
