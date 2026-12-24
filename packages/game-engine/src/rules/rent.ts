import { percentOf, type EconomyConfig, type GameView, type LandTitle, type Money, type PropertyId } from '@rota/shared';
import { HOTEL_LEVEL, activeCompanyCount, getProperty, hasActiveMonopoly } from '../core/selectors';
import { getTitle } from '../data/titles';

/** Multiplicador aplicado à taxa de uma empresa para quem controla `count` empresas. */
export function companyMultiplier(state: GameView, count: number): number {
  const { companyMultipliers } = state.ruleset.economy;
  return companyMultipliers[Math.min(count, companyMultipliers.length) - 1] ?? 0;
}

export interface RentTable {
  basic: Money;
  /** Terreno vazio de quem tem o grupo completo. Igual ao básico na mesa que não dobra. */
  fullGroup: Money;
  /** Na ordem em que se constrói. O último é o hotel. */
  built: { level: number; rent: Money }[];
}

/** Os aluguéis de um terreno com as regras da mesa. */
export function rentTable({ rents }: LandTitle, economy: EconomyConfig): RentTable {
  const basic = rents[0];
  const houses = Array.from({ length: economy.housesPerHotel }, (_, i) => ({ level: i + 1, rent: rents[i + 1]! }));
  const hotel = { level: HOTEL_LEVEL, rent: percentOf(rents[HOTEL_LEVEL], economy.hotelRentPercent) };
  return { basic, fullGroup: basic * economy.monopolyRentMultiplier, built: [...houses, hotel] };
}

/** Aluguel devido por um visitante. Zero se o título estiver livre ou hipotecado. */
export function rentFor(state: GameView, propertyId: PropertyId, diceSum: number): Money {
  const { ownerId, mortgaged, level } = getProperty(state, propertyId);
  if (!ownerId || mortgaged) return 0;

  const title = getTitle(propertyId);
  if (title.kind === 'COMPANY') {
    return diceSum * title.feePerPoint * companyMultiplier(state, activeCompanyCount(state, ownerId));
  }

  const { basic, fullGroup, built } = rentTable(title, state.ruleset.economy);
  if (level > 0) return built.find((item) => item.level === level)!.rent;
  return hasActiveMonopoly(state, ownerId, title.groupId) ? fullGroup : basic;
}
