import type { PlayerId, PropertyId } from '@rota/shared';
import type { BotMove } from './index';

/** Turnos até um bot propor de novo com o mesmo título. Dobram a cada vez: insistir cansaria quem já disse não. */
const TURNS_BETWEEN_OFFERS = 12;
const MOST_DOUBLINGS = 3;
/** Turnos de sossego de uma pessoa depois de ouvir uma proposta. Cada bot espera pelo título que pediu; ela ouve todos. */
const TURNS_OF_PEACE = 8;

/**
 * O que os bots de uma mesa já propuseram. O estado da partida não guarda uma proposta recusada, e um bot que esquecesse
 * dela a repetiria para sempre. Não é segredo nem decide regra: perdida, só faz alguém ouvir de novo um pedido.
 */
export class OfferMemory {
  private readonly offers = new Map<string, { turn: number; times: number }>();
  /** Quando cada um ouviu a última proposta. */
  private readonly heardAt = new Map<PlayerId, number>();

  mayOffer(turn: number, fromId: PlayerId, propertyId: PropertyId): boolean {
    const last = this.offers.get(`${fromId}:${propertyId}`);
    return !last || turn - last.turn >= TURNS_BETWEEN_OFFERS * 2 ** Math.min(MOST_DOUBLINGS, last.times - 1);
  }

  /** Se esta pessoa ouviu uma proposta há pouco, de qualquer bot. */
  isAtPeace(turn: number, playerId: PlayerId): boolean {
    return turn - (this.heardAt.get(playerId) ?? -Infinity) < TURNS_OF_PEACE;
  }

  /** O dono pôs a placa "Vende-se": o que ele recusou antes deixa de contar, e todos podem perguntar de novo. */
  invite(propertyId: PropertyId): void {
    for (const key of this.offers.keys()) if (key.endsWith(`:${propertyId}`)) this.offers.delete(key);
  }

  /** Anota a jogada, se ela for uma proposta. */
  note(turn: number, { playerId, action }: BotMove): void {
    if (action.type !== 'PROPOSE_TRADE') return;
    this.heardAt.set(action.toId, turn);
    for (const id of [...action.offer.propertyIds, ...action.request.propertyIds]) {
      const key = `${playerId}:${id}`;
      this.offers.set(key, { turn, times: (this.offers.get(key)?.times ?? 0) + 1 });
    }
  }
}
