import type { GameEvent, Money, PlayerId, PropertyId } from '@rota/shared';

export interface TitleIncome {
  propertyId: PropertyId;
  rent: Money;
  visits: number;
  /** Quem mais cobrou nele: um título pode ter trocado de mãos. */
  collectorId: PlayerId;
  changedHands: boolean;
}

/** Os títulos que mais cobraram aluguel na partida, do maior para o menor. */
export function topTitles(events: readonly GameEvent[], count: number): TitleIncome[] {
  const byTitle = new Map<PropertyId, { visits: number; byOwner: Map<PlayerId, Money> }>();
  for (const event of events) {
    if (event.type !== 'MONEY' || event.reason !== 'RENT' || !event.propertyId) continue;
    const income = byTitle.get(event.propertyId) ?? { visits: 0, byOwner: new Map<PlayerId, Money>() };
    income.visits += 1;
    income.byOwner.set(event.to, (income.byOwner.get(event.to) ?? 0) + event.amount);
    byTitle.set(event.propertyId, income);
  }
  return [...byTitle]
    .map(([propertyId, { visits, byOwner }]) => {
      const owners = [...byOwner].sort(([, a], [, b]) => b - a);
      return { propertyId, visits, rent: owners.reduce((sum, [, rent]) => sum + rent, 0), collectorId: owners[0]![0], changedHands: owners.length > 1 };
    })
    .sort((a, b) => b.rent - a.rent)
    .slice(0, count);
}
