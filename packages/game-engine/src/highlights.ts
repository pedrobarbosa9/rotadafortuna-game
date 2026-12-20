import type { GameEvent, GameEventType } from '@rota/shared';

const TOP_RENTS = 2;
const LAST_MOMENTS = 5;

/** Os únicos tipos que `selectHighlights` olha. Quem lê de um banco não precisa trazer os outros. */
export const HIGHLIGHT_EVENT_TYPES: readonly GameEventType[] = ['MONEY', 'PLAYER_ELIMINATED', 'TRADE_ACCEPTED', 'BUILT'];

const rentOf = (event: GameEvent): number => (event.type === 'MONEY' && event.reason === 'RENT' ? event.amount : 0);

/** Momentos que contam a partida: os maiores aluguéis e as últimas falências, negócios e hotéis, na ordem em que aconteceram. */
export function selectHighlights(events: readonly GameEvent[]): GameEvent[] {
  const rents = events
    .filter((event) => rentOf(event) > 0)
    .sort((a, b) => rentOf(b) - rentOf(a) || a.seq - b.seq)
    .slice(0, TOP_RENTS);
  const moments = events
    .filter(
      (event) =>
        event.type === 'PLAYER_ELIMINATED' ||
        event.type === 'TRADE_ACCEPTED' ||
        (event.type === 'BUILT' && event.level === 5),
    )
    .slice(-LAST_MOMENTS);
  return [...rents, ...moments].sort((a, b) => a.seq - b.seq);
}
