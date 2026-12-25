import type { GameView, GroupId, LandTitle, Money, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import {
  HOTEL_LEVEL,
  buildingSaleValue,
  buildingsWorth,
  buildsAsGroup,
  getPlayer,
  getProperty,
  hotelsOf,
  housesOf,
  levelAfterBuilding,
  levelAfterSale,
  ownsGroup,
} from '../core/selectors';
import { findTitle, landsOfGroup } from '../data/titles';
import { checkCanInvest, checkCanRaiseFunds } from './permissions';

function findOwnLand(state: GameView, playerId: PlayerId, propertyId: PropertyId): LandTitle | RuleError {
  const title = findTitle(propertyId);
  if (!title) return new RuleError('UNKNOWN_PROPERTY', 'Esse título não existe.');
  if (title.kind !== 'LAND') return new RuleError('NOT_BUILDABLE', 'Empresas não recebem construções.');
  if (getProperty(state, propertyId).ownerId !== playerId) {
    return new RuleError('NOT_OWNER', 'Esse terreno não é seu.');
  }
  return title;
}

function levelsOfGroup(state: GameView, groupId: GroupId): number[] {
  return landsOfGroup(groupId).map((land) => getProperty(state, land.id).level);
}

/** Se a mesa deixa construir neste terreno sozinho, sem olhar o resto do grupo. */
const standsAlone = (state: GameView, propertyId: PropertyId): boolean =>
  state.ruleset.buildRule === 'ANY_LAND' || state.openVisit === propertyId;

/** Posse do grupo e hipotecas, conforme a regra da mesa. */
function checkPlace(state: GameView, playerId: PlayerId, { id, groupId }: LandTitle): Violation {
  if (standsAlone(state, id)) {
    return getProperty(state, id).mortgaged ? new RuleError('MORTGAGED', 'Resgate a hipoteca deste terreno antes de construir.') : null;
  }
  if (!ownsGroup(state, playerId, groupId)) {
    return new RuleError(
      'INCOMPLETE_GROUP',
      state.ruleset.buildRule === 'ON_VISIT'
        ? 'Complete o grupo de cor ou pare neste terreno para construir.'
        : 'Complete o grupo de cor para construir.',
    );
  }
  return landsOfGroup(groupId).some((item) => getProperty(state, item.id).mortgaged)
    ? new RuleError('MORTGAGED', 'Resgate as hipotecas do grupo antes de construir.')
    : null;
}

export function checkBuild(state: GameView, playerId: PlayerId, propertyId: PropertyId): Violation {
  const land = findOwnLand(state, playerId, propertyId);
  if (land instanceof RuleError) return land;
  const timing = checkCanInvest(state, playerId);
  if (timing) return timing;

  const denied = checkPlace(state, playerId, land);
  if (denied) return denied;
  const { level } = getProperty(state, propertyId);
  if (level >= HOTEL_LEVEL) return new RuleError('MAX_LEVEL', 'Esse terreno já tem um hotel.');
  if (!standsAlone(state, propertyId) && level > Math.min(...levelsOfGroup(state, land.groupId))) {
    return new RuleError('UNEVEN', 'Construa por igual: há terrenos do grupo com menos construções.');
  }

  const buildsHotel = levelAfterBuilding(state.ruleset.economy, level) === HOTEL_LEVEL;
  if (buildsHotel && state.bank.hotels < 1) {
    return new RuleError('NO_STOCK', 'O banco está sem hotéis no estoque.');
  }
  if (!buildsHotel && state.bank.houses < 1) {
    return new RuleError('NO_STOCK', 'O banco está sem casas no estoque.');
  }
  if (getPlayer(state, playerId).cash < land.buildCost) {
    return new RuleError('INSUFFICIENT_FUNDS', 'Saldo insuficiente para construir aqui.');
  }
  return null;
}

export function checkSellBuilding(state: GameView, playerId: PlayerId, propertyId: PropertyId): Violation {
  const land = findOwnLand(state, playerId, propertyId);
  if (land instanceof RuleError) return land;
  const timing = checkCanRaiseFunds(state, playerId);
  if (timing) return timing;

  const { level } = getProperty(state, propertyId);
  if (level === 0) return new RuleError('NO_BUILDINGS', 'Não há construções para vender aqui.');
  if (buildsAsGroup(state) && level < Math.max(...levelsOfGroup(state, land.groupId))) {
    return new RuleError('UNEVEN', 'Venda por igual: há terrenos do grupo com mais construções.');
  }
  const { housesPerHotel } = state.ruleset.economy;
  if (level === HOTEL_LEVEL && state.bank.houses < housesPerHotel) {
    return new RuleError(
      'NO_STOCK',
      `O banco não tem ${housesPerHotel} casas para trocar pelo hotel. Você ainda pode vender tudo do grupo de uma vez.`,
    );
  }
  return null;
}

/**
 * Vende de uma vez tudo que há no grupo. Não depende do estoque de casas, então um jogador
 * com hotéis nunca fica preso a uma dívida por falta de peças no banco.
 */
export function checkLiquidateGroup(state: GameView, playerId: PlayerId, groupId: GroupId): Violation {
  const timing = checkCanRaiseFunds(state, playerId);
  if (timing) return timing;
  const lands = landsOfGroup(groupId);
  if (lands.length === 0) return new RuleError('UNKNOWN_PROPERTY', 'Esse grupo não existe.');
  const mine = lands.map((land) => getProperty(state, land.id)).filter(({ ownerId }) => ownerId === playerId);
  if (mine.length === 0 || (buildsAsGroup(state) && mine.length < lands.length)) {
    return new RuleError('NOT_OWNER', 'Esse grupo não é seu.');
  }
  if (mine.every(({ level }) => level === 0)) {
    return new RuleError('NO_BUILDINGS', 'Não há construções para vender nesse grupo.');
  }
  return null;
}

/** Troca o nível de um terreno movendo as peças entre o tabuleiro e o estoque do banco. */
function setLevel(draft: Draft, propertyId: PropertyId, level: number): void {
  const property = getProperty(draft.state, propertyId);
  const { bank } = draft.state;
  bank.houses += housesOf(property.level) - housesOf(level);
  bank.hotels += hotelsOf(property.level) - hotelsOf(level);
  if (bank.houses < 0 || bank.hotels < 0) {
    throw new RuleError('NO_STOCK', 'O banco não tem peças suficientes.');
  }
  property.level = level;
}

export function build(draft: Draft, playerId: PlayerId, propertyId: PropertyId): void {
  assertAllowed(checkBuild(draft.state, playerId, propertyId));
  const land = findTitle(propertyId) as LandTitle;
  const level = levelAfterBuilding(draft.state.ruleset.economy, getProperty(draft.state, propertyId).level);
  draft.emit({ type: 'BUILT', playerId, propertyId, level });
  draft.transfer(playerId, 'BANK', land.buildCost, 'BUILD', propertyId);
  setLevel(draft, propertyId, level);
  // Uma parada, uma construção.
  if (draft.state.openVisit === propertyId) draft.state.openVisit = null;
  getPlayer(draft.state, playerId).stats.buildings += 1;
}

export function sellBuilding(draft: Draft, playerId: PlayerId, propertyId: PropertyId): void {
  assertAllowed(checkSellBuilding(draft.state, playerId, propertyId));
  const land = findTitle(propertyId) as LandTitle;
  const level = levelAfterSale(draft.state.ruleset.economy, getProperty(draft.state, propertyId).level);
  draft.emit({ type: 'BUILDING_SOLD', playerId, propertyId, level });
  setLevel(draft, propertyId, level);
  draft.transfer('BANK', playerId, buildingSaleValue(draft.state, land), 'BUILDING_SALE', propertyId);
}

/** Devolve ao estoque as peças que a pessoa tem no grupo e informa o valor de venda apurado, sem pagar ninguém. */
export function demolishGroup(draft: Draft, playerId: PlayerId, groupId: GroupId): Money {
  let total = 0;
  for (const land of landsOfGroup(groupId)) {
    if (getProperty(draft.state, land.id).ownerId !== playerId) continue;
    total += buildingsWorth(draft.state, land);
    setLevel(draft, land.id, 0);
  }
  return total;
}

export function liquidateGroup(draft: Draft, playerId: PlayerId, groupId: GroupId): void {
  assertAllowed(checkLiquidateGroup(draft.state, playerId, groupId));
  const amount = demolishGroup(draft, playerId, groupId);
  draft.emit({ type: 'GROUP_LIQUIDATED', playerId, groupId, amount });
  draft.transfer('BANK', playerId, amount, 'BUILDING_SALE');
}
