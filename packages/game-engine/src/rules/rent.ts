import { percentOf, type EconomyConfig, type GameView, type LandTitle, type Money, type PropertyId } from '@rota/shared';
import { HOTEL_LEVEL, activeCompanyCount, getProperty, hasActiveMonopoly } from '../core/selectors';
import { getTitle } from '../data/titles';
import { FESTIVAL_RENT_MULTIPLIER, isInFestival } from './festival';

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

/** Com construções, o valor não depende de quem tem o resto do grupo. */
const builtRent = ({ rents }: LandTitle, level: number, economy: EconomyConfig): Money =>
  level === HOTEL_LEVEL ? percentOf(rents[HOTEL_LEVEL], economy.hotelRentPercent) : rents[level]!;

/** Os aluguéis de um terreno com as regras da mesa. */
export function rentTable(land: LandTitle, economy: EconomyConfig): RentTable {
  const [basic] = land.rents;
  const levels = [...Array.from({ length: economy.housesPerHotel }, (_, i) => i + 1), HOTEL_LEVEL];
  return {
    basic,
    fullGroup: basic * economy.monopolyRentMultiplier,
    built: levels.map((level) => ({ level, rent: builtRent(land, level, economy) })),
  };
}

/** O aluguel fora de qualquer festa. Zero se o título estiver livre ou hipotecado. */
export function usualRent(state: GameView, propertyId: PropertyId, diceSum: number): Money {
  const { ownerId, mortgaged, level } = getProperty(state, propertyId);
  if (!ownerId || mortgaged) return 0;

  const title = getTitle(propertyId);
  if (title.kind === 'COMPANY') {
    return diceSum * title.feePerPoint * companyMultiplier(state, activeCompanyCount(state, ownerId));
  }

  const { economy } = state.ruleset;
  if (level > 0) return builtRent(title, level, economy);
  return title.rents[0] * (hasActiveMonopoly(state, ownerId, title.groupId) ? economy.monopolyRentMultiplier : 1);
}

/** O que um visitante deve agora, com a festa. */
export function rentFor(state: GameView, propertyId: PropertyId, diceSum: number): Money {
  const title = getTitle(propertyId);
  const times = title.kind === 'LAND' && isInFestival(state, title.groupId) ? FESTIVAL_RENT_MULTIPLIER : 1;
  return usualRent(state, propertyId, diceSum) * times;
}
