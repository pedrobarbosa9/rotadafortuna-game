import {
  GROUPS,
  HOTEL_LEVEL,
  buildingSaleValue,
  buildingsWorth,
  canLiquidateGroup,
  getPropertyActions,
  getTitle,
  landsOfGroup,
  mortgageValue,
  propertiesOf,
} from '@rota/game-engine';
import type { GameAction, GameView, Money, PlayerId } from '@rota/shared';

export interface FundingOption {
  key: string;
  label: string;
  amount: Money;
  action: GameAction;
}

/** Tudo que o devedor pode transformar em dinheiro agora, segundo as regras. */
export function fundingOptions(game: GameView, playerId: PlayerId): FundingOption[] {
  const ids = propertiesOf(game, playerId);
  const mortgages = ids
    .filter((id) => getPropertyActions(game, playerId, id).mortgage.allowed)
    .map((propertyId): FundingOption => ({
      key: `hipoteca-${propertyId}`,
      label: `Hipotecar ${getTitle(propertyId).name}`,
      amount: mortgageValue(game, propertyId),
      action: { type: 'MORTGAGE', propertyId },
    }));

  const sales = GROUPS.flatMap((group): FundingOption[] => {
    const lands = landsOfGroup(group.id);
    const sellable = lands.filter((land) => getPropertyActions(game, playerId, land.id).sellBuilding.allowed);
    if (sellable.length > 0) {
      return sellable.map((land) => ({
        key: `venda-${land.id}`,
        label: `Vender ${game.properties[land.id]!.level === HOTEL_LEVEL ? 'o hotel' : 'uma casa'} de ${land.name}`,
        amount: buildingSaleValue(game, land),
        action: { type: 'SELL_BUILDING', propertyId: land.id },
      }));
    }
    // Sem casas no estoque para trocar pelo hotel, a saída é vender o grupo inteiro.
    if (!canLiquidateGroup(game, playerId, group.id).allowed) return [];
    return [
      {
        key: `grupo-${group.id}`,
        label: `Vender tudo em ${group.name}`,
        amount: lands.reduce((sum, land) => sum + buildingsWorth(game, land), 0),
        action: { type: 'LIQUIDATE_GROUP', groupId: group.id },
      },
    ];
  });
  return [...mortgages, ...sales];
}
