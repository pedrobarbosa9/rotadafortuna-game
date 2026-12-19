import type { PlayerId, PlayerState, PublicGameState } from '@rota/shared';
import { useClient } from '../services/store';

/** Partida em tela. Só usar dentro da mesa, onde ela sempre existe. */
export function useGame(): PublicGameState {
  const game = useClient((state) => state.game);
  if (!game) throw new Error('useGame fora de uma partida.');
  return game;
}

export function useMyId(): PlayerId {
  return useClient((state) => state.session?.playerId ?? '');
}

export function useMe(): PlayerState | undefined {
  const id = useMyId();
  return useGame().players[id];
}
