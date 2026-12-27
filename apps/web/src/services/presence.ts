import type { PlayerId } from '@rota/shared';

/** Uma tela que apaga ou uma troca de rede costuma voltar antes disto. */
export const SHORT_ABSENCE_MS = 10_000;

/**
 * Quem caiu e quem voltou, sem alarme falso: com celulares na mesa, a tela de alguém apaga a todo momento, e cada vez
 * rendia dois avisos por cima do tabuleiro. O cartão da pessoa mostra a queda na hora. O aviso escrito fica para a
 * ausência que dura, e a volta só é contada a quem soube da saída.
 */
export function createPresenceNews(tell: (playerId: PlayerId, news: 'AWAY' | 'BACK') => void) {
  const pending = new Map<PlayerId, ReturnType<typeof setTimeout>>();
  const told = new Set<PlayerId>();

  const forget = (playerId: PlayerId): void => {
    clearTimeout(pending.get(playerId));
    pending.delete(playerId);
  };

  return {
    dropped(playerId: PlayerId): void {
      forget(playerId);
      const timer = setTimeout(() => {
        pending.delete(playerId);
        told.add(playerId);
        tell(playerId, 'AWAY');
      }, SHORT_ABSENCE_MS);
      pending.set(playerId, timer);
    },
    returned(playerId: PlayerId): void {
      forget(playerId);
      if (told.delete(playerId)) tell(playerId, 'BACK');
    },
    left(playerId: PlayerId): void {
      forget(playerId);
      told.delete(playerId);
    },
  };
}
