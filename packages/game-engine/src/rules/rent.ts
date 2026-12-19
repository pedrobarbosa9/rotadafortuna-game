import type { GameView, Money, PropertyId } from '@rota/shared';
import { activeCompanyCount, getProperty, hasActiveMonopoly } from '../core/selectors';
import { getTitle } from '../data/titles';

/** Multiplicador aplicado à taxa de uma empresa para quem controla `count` empresas. */
export function companyMultiplier(state: GameView, count: number): number {
  const { companyMultipliers } = state.ruleset.economy;
  return companyMultipliers[Math.min(count, companyMultipliers.length) - 1] ?? 0;
}

/** Aluguel devido por um visitante. Zero se o título estiver livre ou hipotecado. */
export function rentFor(state: GameView, propertyId: PropertyId, diceSum: number): Money {
  const { ownerId, mortgaged, level } = getProperty(state, propertyId);
  if (!ownerId || mortgaged) return 0;

  const title = getTitle(propertyId);
  if (title.kind === 'COMPANY') {
    return diceSum * title.feePerPoint * companyMultiplier(state, activeCompanyCount(state, ownerId));
  }

  const base = title.rents[level] ?? 0;
  const doubled = level === 0 && hasActiveMonopoly(state, ownerId, title.groupId);
  return doubled ? base * state.ruleset.economy.monopolyRentMultiplier : base;
}
