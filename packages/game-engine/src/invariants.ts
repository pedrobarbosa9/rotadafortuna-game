import type { GameState } from '@rota/shared';
import { HOTEL_LEVEL, buildingSteps, buildsAsGroup, getPlayer, getProperty, hasReachedGoal, hotelsOf, housesOf, isActive, isBlockedByBuildings } from './core/selectors';
import { BOARD_SIZE, JAIL_POSITION } from './data/board';
import { CARDS } from './data/cards';
import { GROUPS, LANDS, TITLES, findTitle, landsOfGroup } from './data/titles';
import { FESTIVAL_ROUNDS } from './rules/festival';
import { actingPlayerId } from './rules/permissions';

/**
 * Verdades que nenhuma jogada pode quebrar. Devolve a lista de violações (vazia = íntegro).
 * Os testes rodam isto a cada passo; o servidor, antes de salvar qualquer estado.
 */
export function findInvariantViolations(state: GameState): string[] {
  const problems: string[] = [];
  const expect = (condition: boolean, message: string): void => {
    if (!condition) problems.push(message);
  };
  const { economy } = state.ruleset;
  const asGroup = buildsAsGroup(state);
  const players = state.order.map((id) => getPlayer(state, id));

  // Dinheiro: inteiro, nunca negativo, total conservado.
  const total = players.reduce((sum, player) => sum + player.cash, state.bank.cash);
  expect(total === economy.bankReserve + state.bank.issued, `dinheiro total divergente: ${total}`);
  expect(Number.isSafeInteger(state.bank.cash) && state.bank.cash >= 0, 'saldo do banco inválido');
  const { squarePrize } = state.bank;
  expect(Number.isSafeInteger(squarePrize) && squarePrize >= 0, 'prêmio da praça inválido');
  expect(state.ruleset.squarePrize || squarePrize === 0, 'prêmio da praça em uma mesa sem ele');
  const { festival } = state;
  expect(state.ruleset.festival === (festival !== null), 'festa em uma mesa sem ela, ou o contrário');
  expect(
    festival === null ||
      (GROUPS.some(({ id }) => id === festival.groupId) && festival.turnsLeft >= 1 && festival.turnsLeft <= FESTIVAL_ROUNDS * players.length),
    'festa em um grupo que não existe, ou sem fim',
  );
  for (const player of players) {
    expect(Number.isSafeInteger(player.cash) && player.cash >= 0, `saldo inválido: ${player.id}`);
    expect(player.position >= 0 && player.position < BOARD_SIZE, `posição inválida: ${player.id}`);
    expect(!player.jailed || player.position === JAIL_POSITION, `detido fora da detenção: ${player.id}`);
    if (player.status !== 'ACTIVE') {
      expect(player.cash === 0 && player.heldCards.length === 0, `eliminado com bens: ${player.id}`);
    }
  }

  // Peças: o que está no tabuleiro mais o estoque é sempre o total da caixa.
  const levels = LANDS.map((land) => getProperty(state, land.id).level);
  const houses = levels.reduce((sum, level) => sum + housesOf(level), 0);
  const hotels = levels.reduce((sum, level) => sum + hotelsOf(level), 0);
  expect(state.bank.houses >= 0 && houses + state.bank.houses === economy.houseStock, 'estoque de casas divergente');
  expect(state.bank.hotels >= 0 && hotels + state.bank.hotels === economy.hotelStock, 'estoque de hotéis divergente');

  // Títulos e construções.
  for (const title of TITLES) {
    const property = getProperty(state, title.id);
    if (property.ownerId) expect(isActive(state, property.ownerId), `dono inativo: ${title.name}`);
    else expect(!property.mortgaged && property.level === 0, `título livre com estado: ${title.name}`);
    if (title.kind === 'COMPANY') expect(property.level === 0, `empresa com construção: ${title.name}`);
  }
  for (const group of GROUPS) {
    const properties = landsOfGroup(group.id).map((land) => getProperty(state, land.id));
    const groupLevels = properties.map((property) => property.level);
    const highest = Math.max(...groupLevels);
    const steps = groupLevels.map((level) => buildingSteps(economy, level));
    if (asGroup) expect(Math.max(...steps) - Math.min(...steps) <= 1, `construção desigual: ${group.name}`);
    expect(
      groupLevels.every((level) => level === HOTEL_LEVEL || (level >= 0 && level <= economy.housesPerHotel)),
      `nível de construção que não existe: ${group.name}`,
    );
    expect(
      properties.every(({ level, ownerId, mortgaged }) => level === 0 || (ownerId !== null && !mortgaged)),
      `construção sem dono ou com hipoteca: ${group.name}`,
    );
    if (asGroup && highest > 0) {
      expect(new Set(properties.map((property) => property.ownerId)).size === 1, `construção sem grupo: ${group.name}`);
      expect(properties.every((property) => !property.mortgaged), `construção com hipoteca: ${group.name}`);
    }
  }

  const { forSale } = state;
  expect(new Set(forSale).size === forSale.length, 'duas placas no mesmo título');
  expect(
    forSale.every((id) => state.properties[id]?.ownerId && !isBlockedByBuildings(state, id)),
    'placa em um título sem dono, ou que não pode ser negociado',
  );

  const { openVisit } = state;
  expect(
    openVisit === null || (state.ruleset.buildRule === 'ON_VISIT' && state.phase !== 'GAME_OVER' && findTitle(openVisit)?.kind === 'LAND'),
    'parada em terreno próprio fora da regra',
  );

  // Cartas: cada uma em exatamente um lugar.
  const cards = [
    ...Object.values(state.decks).flatMap((deck) => [...deck.draw, ...deck.discard]),
    ...players.flatMap((player) => player.heldCards),
  ];
  expect(cards.length === CARDS.length && new Set(cards).size === CARDS.length, 'cartas perdidas ou duplicadas');

  // Só quem joga decide encerrar, e a proposta não sobrevive ao acordo.
  const votes = state.ending?.votes ?? [];
  expect(new Set(votes).size === votes.length && votes.every((id) => isActive(state, id)), 'voto de quem não joga, ou repetido');
  expect(!state.ending || (votes.length > 0 && state.phase !== 'GAME_OVER'), 'proposta de encerrar sem dono ou depois do fim');

  // Fase coerente com o que está pendente.
  if (state.phase !== 'GAME_OVER') {
    expect(isActive(state, state.currentPlayerId) || state.auction !== null || state.debts.length > 0, 'vez de eliminado');
    expect((state.phase === 'AUCTION') === (state.auction !== null), 'fase de leilão incoerente');
    expect((state.phase === 'DEBT_RESOLUTION') === state.debts.length > 0, 'fase de dívida incoerente');
    const hasDecision = actingPlayerId(state) !== null;
    expect(state.turnTimer === null || (state.clock !== null && hasDecision), 'prazo de decisão sem decisão ou sem relógio');
    expect(
      (state.phase === 'WAITING_FOR_PURCHASE_DECISION') === (state.pendingPurchase !== null),
      'fase de compra incoerente',
    );
  } else {
    expect(state.result !== null, 'partida encerrada sem resultado');
    expect(state.result?.reason !== 'GOAL' || hasReachedGoal(state, state.result.winnerId), 'venceu pela meta sem estar nela');
  }
  return problems;
}
