import type { GameAction } from '@rota/shared';
import { act } from '../services/client';
import { useClient } from '../services/store';
import { useAsync } from './useAsync';

/** Envio de ações da partida. `locked` cobre resposta pendente, animação em curso e falta de conexão. */
export function useAct(): { locked: boolean; send: (action: GameAction) => void } {
  const { pending, run } = useAsync();
  const busy = useClient((state) => state.scene.busy);
  const online = useClient((state) => state.connection === 'online');
  return { locked: pending || busy || !online, send: (action) => run(() => act(action)) };
}
