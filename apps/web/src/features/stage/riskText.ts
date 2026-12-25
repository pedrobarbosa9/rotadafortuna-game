import { ROLL_WAYS, getPlayer, getTitle, rollOutlook } from '@rota/game-engine';
import { formatMoney, type GameView, type PlayerId } from '@rota/shared';

/** A chance de pagar aluguel no próximo lançamento e o pior caso. Null se nenhum título ao alcance cobra. */
export function riskText(game: GameView, playerId: PlayerId): string | null {
  const { ways, worst } = rollOutlook(game, playerId);
  if (!worst) return null;
  const isTooMuch = worst.rent > getPlayer(game, playerId).cash;
  return `Chance de pagar aluguel: ${Math.round((ways / ROLL_WAYS) * 100)}%. No pior caso, ${formatMoney(worst.rent)} em ${getTitle(worst.propertyId).name}${isTooMuch ? ', mais do que você tem em caixa' : ''}.`;
}
