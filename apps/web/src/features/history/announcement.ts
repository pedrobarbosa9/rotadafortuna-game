import type { GameEvent, PlayerId, PlayerState } from '@rota/shared';
import { describeEvent } from './describeEvent';

/**
 * O que um leitor de tela fala sozinho, sem a pessoa procurar. Só o que muda a situação da mesa: ler
 * cada evento atropelaria a fala com detalhes que já estão no histórico.
 */
export function announcementFor(event: GameEvent, players: Record<PlayerId, PlayerState>, myId: PlayerId): string | null {
  switch (event.type) {
    case 'TURN_STARTED':
      return event.playerId === myId ? 'Sua vez.' : `Vez de ${players[event.playerId]?.name ?? 'outra pessoa'}.`;
    case 'MONEY':
      return event.reason === 'RENT' ? (describeEvent(event, players)?.text ?? null) : null;
    case 'TURN_TIMED_OUT':
    case 'CARD_DRAWN':
    case 'JAILED':
    case 'AUCTION_STARTED':
    case 'DEBT_PENDING':
    case 'PLAYER_ELIMINATED':
    case 'GAME_OVER':
      return describeEvent(event, players)?.text ?? null;
    default:
      return null;
  }
}
