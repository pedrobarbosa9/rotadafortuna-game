import type { GameEvent, PlayerId } from '@rota/shared';
import { describeEvent, type EventScene } from './describeEvent';

/**
 * O que um leitor de tela fala sozinho, sem a pessoa procurar. Só o que muda a situação da mesa: ler
 * cada evento atropelaria a fala com detalhes que já estão no histórico.
 */
export function announcementFor(event: GameEvent, scene: EventScene, myId: PlayerId): string | null {
  switch (event.type) {
    case 'TURN_STARTED':
      return event.playerId === myId ? 'Sua vez.' : `Vez de ${scene.players[event.playerId]?.name ?? 'outra pessoa'}.`;
    case 'MONEY':
      return event.reason === 'RENT' ? (describeEvent(event, scene)?.text ?? null) : null;
    case 'PARTY_STARTED':
    case 'FESTIVAL_STARTED':
    case 'TURN_TIMED_OUT':
    case 'CARD_DRAWN':
    case 'JAILED':
    case 'AUCTION_STARTED':
    case 'PUT_UP_FOR_SALE':
    case 'DEBT_PENDING':
    case 'PLAYER_ELIMINATED':
    case 'BOT_CONTROL':
    case 'END_PROPOSED':
    case 'END_ANSWERED':
    case 'GAME_OVER':
      return describeEvent(event, scene)?.text ?? null;
    default:
      return null;
  }
}
