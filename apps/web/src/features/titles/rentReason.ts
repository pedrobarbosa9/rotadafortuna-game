import { FESTIVAL_RENT_MULTIPLIER, getTitle, hotelsOf, rentTable } from '@rota/game-engine';
import type { Debt, EconomyConfig, LandTitle, Money } from '@rota/shared';

export const FULL_GROUP = 'com o grupo completo';
const IN_FESTIVAL = 'em dobro pela festa';

/** O que uma cobrança conta, esteja ela no histórico ou ainda por pagar. */
type RentCharge = Pick<Debt, 'propertyId' | 'amount' | 'inFestival'>;

/** O que cada aluguel depois do básico exige, como na escritura. */
export function rentLevelLabel(level: number): string {
  if (hotelsOf(level)) return 'com hotel';
  return level === 1 ? 'com 1 casa' : `com ${level} casas`;
}

/**
 * Por que o aluguel de um terreno foi esse. A cobrança não guarda quantas casas havia, mas o valor diz: nenhum se
 * repete na mesma escritura, quaisquer que sejam as regras da mesa (um teste confere). A festa é a exceção, porque
 * dobra como o grupo completo: ela vem marcada na cobrança. Null no aluguel básico e nas
 * empresas, em que o valor não basta.
 */
export function rentReason(economy: EconomyConfig, { propertyId, amount, inFestival }: RentCharge): string | null {
  const title = getTitle(propertyId!);
  if (title.kind !== 'LAND') return null;
  return [usualReason(economy, title, inFestival ? amount / FESTIVAL_RENT_MULTIPLIER : amount), inFestival ? IN_FESTIVAL : null].filter(Boolean).join(', ') || null;
}

function usualReason(economy: EconomyConfig, title: LandTitle, amount: Money): string | null {
  const { basic, fullGroup, built } = rentTable(title, economy);
  if (amount === basic) return null;
  if (amount === fullGroup) return FULL_GROUP;
  const match = built.find(({ rent }) => rent === amount);
  return match ? rentLevelLabel(match.level) : null;
}
