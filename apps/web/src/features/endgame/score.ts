import type { RoomPlayerView } from '@rota/shared';

export const winsText = (wins: number): string => (wins === 1 ? '1 vitória' : `${wins} vitórias`);

/** Quem venceu mais vem primeiro. Null até a segunda partida: depois da primeira, a tela já diz quem venceu. */
export function scoreOf(players: readonly RoomPlayerView[]): RoomPlayerView[] | null {
  const played = players.reduce((sum, { wins }) => sum + wins, 0);
  return played < 2 ? null : [...players].sort((a, b) => b.wins - a.wins);
}
