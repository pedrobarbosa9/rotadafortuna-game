import {
  percentOf,
  type EconomyConfig,
  type GameView,
  type LandTitle,
  type Money,
  type PlayerId,
  type PlayerState,
  type PropertyId,
  type PropertyState,
} from '@rota/shared';
import { COMPANIES, LANDS, TITLES, findTitle, getTitle, landsOfGroup } from '../data/titles';
import { RuleError } from './errors';

/** Vale também onde o hotel vem depois de três casas: ali nenhum terreno passa pelo nível 4. */
export const HOTEL_LEVEL = 5;

export function getPlayer(state: GameView, playerId: PlayerId): PlayerState {
  const player = state.players[playerId];
  if (!player) throw new RuleError('NOT_PLAYER', 'Esse jogador não está na partida.');
  return player;
}

export function getProperty(state: GameView, propertyId: PropertyId): PropertyState {
  const property = state.properties[propertyId];
  if (!property || !findTitle(propertyId)) {
    throw new RuleError('UNKNOWN_PROPERTY', 'Esse título não existe.');
  }
  return property;
}

export function isActive(state: GameView, playerId: PlayerId): boolean {
  return state.players[playerId]?.status === 'ACTIVE';
}

export function activePlayers(state: GameView): PlayerState[] {
  return state.order.map((id) => getPlayer(state, id)).filter((player) => player.status === 'ACTIVE');
}

/** Demais jogadores ativos, na ordem de jogada a partir do informado. */
export function activeOpponents(state: GameView, playerId: PlayerId): PlayerState[] {
  const start = state.order.indexOf(playerId);
  const rotated = [...state.order.slice(start + 1), ...state.order.slice(0, start)];
  return rotated.map((id) => getPlayer(state, id)).filter((player) => player.status === 'ACTIVE');
}

export function propertiesOf(state: GameView, playerId: PlayerId): PropertyId[] {
  return TITLES.filter((title) => state.properties[title.id]?.ownerId === playerId).map((t) => t.id);
}

export function housesOf(level: number): number {
  return level < HOTEL_LEVEL ? level : 0;
}

export function hotelsOf(level: number): number {
  return level === HOTEL_LEVEL ? 1 : 0;
}

export function levelAfterBuilding({ housesPerHotel }: EconomyConfig, level: number): number {
  return level === housesPerHotel ? HOTEL_LEVEL : level + 1;
}

export function levelAfterSale({ housesPerHotel }: EconomyConfig, level: number): number {
  return level === HOTEL_LEVEL ? housesPerHotel : level - 1;
}

/** Quantas vezes se construiu no terreno para chegar ao nível: o hotel conta como mais uma depois das casas. */
export function buildingSteps({ housesPerHotel }: EconomyConfig, level: number): number {
  return level === HOTEL_LEVEL ? housesPerHotel + 1 : level;
}

export function ownsGroup(state: GameView, playerId: PlayerId, groupId: string): boolean {
  return landsOfGroup(groupId).every((land) => state.properties[land.id]?.ownerId === playerId);
}

/** Grupo completo e sem hipotecas: condição para dobrar aluguel e para construir. */
export function hasActiveMonopoly(state: GameView, playerId: PlayerId, groupId: string): boolean {
  return (
    ownsGroup(state, playerId, groupId) &&
    landsOfGroup(groupId).every((land) => !state.properties[land.id]?.mortgaged)
  );
}

export function groupHasBuildings(state: GameView, groupId: string): boolean {
  return landsOfGroup(groupId).some((land) => (state.properties[land.id]?.level ?? 0) > 0);
}

/**
 * Na mesa comum o grupo é um bloco: só se constrói com ele inteiro, por igual, e uma casa em um terreno prende os outros.
 * Onde se constrói sem o grupo, cada terreno responde por si.
 */
export const buildsAsGroup = (state: GameView): boolean => state.ruleset.buildRule === 'FULL_GROUP';

/** Títulos que não podem ser hipotecados nem negociados por causa das construções. */
export function isBlockedByBuildings(state: GameView, propertyId: PropertyId): boolean {
  const title = getTitle(propertyId);
  if (title.kind !== 'LAND') return false;
  return buildsAsGroup(state) ? groupHasBuildings(state, title.groupId) : getProperty(state, propertyId).level > 0;
}

/** Empresas hipotecadas não contam para o multiplicador. */
export function activeCompanyCount(state: GameView, playerId: PlayerId): number {
  return COMPANIES.filter((company) => {
    const property = state.properties[company.id];
    return property?.ownerId === playerId && !property.mortgaged;
  }).length;
}

export function buildingTotals(state: GameView, playerId: PlayerId): { houses: number; hotels: number } {
  let houses = 0;
  let hotels = 0;
  for (const land of LANDS) {
    const property = getProperty(state, land.id);
    if (property.ownerId !== playerId) continue;
    houses += housesOf(property.level);
    hotels += hotelsOf(property.level);
  }
  return { houses, hotels };
}

// --- Valores derivados -----------------------------------------------------

export function mortgageValue(state: GameView, propertyId: PropertyId): Money {
  return percentOf(getTitle(propertyId).price, state.ruleset.economy.mortgagePercent);
}

export function redeemCost(state: GameView, propertyId: PropertyId): Money {
  const value = mortgageValue(state, propertyId);
  return value + percentOf(value, state.ruleset.economy.redeemInterestPercent);
}

export function transferFee(state: GameView, propertyId: PropertyId): Money {
  return percentOf(mortgageValue(state, propertyId), state.ruleset.economy.mortgageTransferFeePercent);
}

export function buildingSaleValue(state: GameView, land: LandTitle): Money {
  return percentOf(land.buildCost, state.ruleset.economy.buildingSalePercent);
}

/** Quanto o banco paga por tudo que está construído no terreno. */
export function buildingsWorth(state: GameView, land: LandTitle): Money {
  return buildingSteps(state.ruleset.economy, getProperty(state, land.id).level) * buildingSaleValue(state, land);
}

/** Dinheiro que o jogador consegue levantar sozinho: vender construções e hipotecar tudo. */
export function liquidationValue(state: GameView, playerId: PlayerId): Money {
  return propertiesOf(state, playerId).reduce((total, id) => {
    const title = getTitle(id);
    const buildings = title.kind === 'LAND' ? buildingsWorth(state, title) : 0;
    const mortgage = getProperty(state, id).mortgaged ? 0 : mortgageValue(state, id);
    return total + buildings + mortgage;
  }, 0);
}

export interface Worth {
  cash: Money;
  /** Livres pelo preço de compra; hipotecados, pelo preço menos o custo do resgate. */
  titles: Money;
  /** Pelo valor de venda ao banco. */
  buildings: Money;
}

/** De que é feito o patrimônio usado na classificação. */
export function worthOf(state: GameView, playerId: PlayerId): Worth {
  const worth: Worth = { cash: getPlayer(state, playerId).cash, titles: 0, buildings: 0 };
  for (const id of propertiesOf(state, playerId)) {
    const title = getTitle(id);
    worth.titles += title.price - (getProperty(state, id).mortgaged ? redeemCost(state, id) : 0);
    if (title.kind === 'LAND') worth.buildings += buildingsWorth(state, title);
  }
  return worth;
}

export function netWorth(state: GameView, playerId: PlayerId): Money {
  const { cash, titles, buildings } = worthOf(state, playerId);
  return cash + titles + buildings;
}

/** Se a pessoa está na meta agora. Só vale quando a vez dela começa: até lá, a mesa tem uma volta para tirá-la de lá. */
export const hasReachedGoal = (state: GameView, playerId: PlayerId): boolean =>
  state.worthGoal !== null && netWorth(state, playerId) >= state.worthGoal;
