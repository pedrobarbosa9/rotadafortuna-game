import { RULESETS, getTitle } from '@rota/game-engine';
import type { Money, PropertyId } from '@rota/shared';

/** O que cada aluguel depois do básico exige, na ordem da escritura. */
export const RENT_LEVELS = ['com 1 casa', 'com 2 casas', 'com 3 casas', 'com 4 casas', 'com hotel'] as const;
export const FULL_GROUP = 'com o grupo completo';

/**
 * Por que o aluguel de um terreno foi esse. A cobrança não guarda quantas casas havia, mas o valor diz: nenhum se
 * repete na mesma escritura (um teste confere). Null no aluguel básico e nas empresas, em que o valor não basta.
 */
export function rentReason(propertyId: PropertyId, amount: Money): string | null {
  const title = getTitle(propertyId);
  if (title.kind !== 'LAND') return null;
  const [base, ...built] = title.rents;
  if (amount === base * RULESETS.tradicional.economy.monopolyRentMultiplier) return FULL_GROUP;
  return RENT_LEVELS[built.indexOf(amount)] ?? null;
}
