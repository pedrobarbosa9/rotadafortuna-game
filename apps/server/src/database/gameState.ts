import { CLASSIC, DEFAULT_SETTINGS, TITLES, createRuleset, findInvariantViolations } from '@rota/game-engine';
import {
  BUILD_RULES,
  GAME_STATE_VERSION,
  PAWNS,
  PLAYER_COLORS,
  roomSettingsSchema,
  tableRulesSchema,
  type GameState,
  type PresetId,
  type RoomSettings,
  type TableRules,
} from '@rota/shared';
import { debtSchema, gameResultSchema, tradeSchema } from '@rota/shared/events';
import { z } from 'zod';

/** O que está gravado não pode virar uma partida válida. Nada é apagado nem corrigido às cegas. */
export class UnreadableGameError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'UnreadableGameError';
  }
}

type StoredState = Record<string, unknown>;
/** `MIGRATIONS[n]` leva um estado da versão n para a n + 1. */
type Migrations = Record<number, (state: StoredState) => StoredState>;

/** Os modos de até a versão 2. O com leilão não é igual a nenhum conjunto de regras de hoje. */
const OLD_MODES: Record<string, PresetId> = { tradicional: 'classica', leilao: 'personalizada' };

/**
 * Um passo por versão que já existiu. Campo novo com valor neutro também sobe a versão, mas quem o preenche é o
 * `.default()` do esquema abaixo: o passo devolve o estado como veio.
 */
const MIGRATIONS: Migrations = {
  // O prazo da decisão nasceu sem subir a versão. O servidor anterior a ele abria a partida, guardava o prazo sem o
  // atualizar, e ele voltava valendo para outra situação. Sem prazo gravado, quem volta à mesa recebe um inteiro.
  1: (state) => ({ ...state, turnTimer: null }),
  // Os dois modos viraram conjuntos de regras. O nome gravado continua: é o que a mesa escolheu e o que ela vê. Os
  // parâmetros novos (casas antes do hotel e aluguel dele) entram com o valor que valia, em `fillFromGameData`.
  2: (state) =>
    isRecord(state.ruleset)
      ? { ...state, ruleset: { ...state.ruleset, id: OLD_MODES[String(state.ruleset.id)] ?? state.ruleset.id } }
      : state,
  // Entrou a proposta de encerrar por acordo. Uma partida de antes não tem nenhuma aberta nem recusada.
  3: (state) => state,
  // Entrou a meta de patrimônio. Uma partida de antes não tem nenhuma.
  4: (state) => state,
  // Entraram a escolha de onde se pode construir, o prêmio da Praça Livre e os títulos no começo. Até aqui era só com
  // o grupo completo, sem prêmio e sem título nenhum.
  5: (state) => state,
  // Entrou a placa "Vende-se". Em uma partida de antes, nenhum título tem uma.
  6: (state) => state,
  // Saiu o prêmio da Praça Livre: o dinheiro dele já era do banco, e só a anotação some. A festa deixou de sortear um
  // grupo e passou a ser dada por quem para na praça: a que estava em curso acaba.
  7: (state) => {
    const { ruleset, bank } = state;
    const without = (record: unknown): unknown => (isRecord(record) ? Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'squarePrize')) : record);
    return { ...state, ruleset: without(ruleset), bank: without(bank), festival: null, openFestival: false };
  },
};

const id = z.string().min(1);
const count = z.number().int().min(0);
const money = count;
const instant = z.number();
const dice = z.tuple([z.number().int(), z.number().int()]);

const timer = z.looseObject({ remainingMs: z.number(), runningSince: instant.nullable() });
const stats = z.looseObject({
  rentReceived: money.default(0),
  rentPaid: money.default(0),
  laps: count.default(0),
  purchases: count.default(0),
  buildings: count.default(0),
  trades: count.default(0),
  timesJailed: count.default(0),
});

const player = z.looseObject({
  id,
  name: z.string(),
  color: z.enum(PLAYER_COLORS),
  pawn: z.enum(PAWNS),
  position: count,
  cash: money,
  status: z.enum(['ACTIVE', 'BANKRUPT', 'ABANDONED']),
  jailed: z.boolean(),
  jailAttempts: count.default(0),
  heldCards: z.array(id).default([]),
  eliminationOrder: count.nullable().default(null),
  stats: stats.prefault({}),
});

/**
 * Partida gravada. Tem padrão só o que tem um valor neutro óbvio: um contador que começa em zero,
 * uma lista vazia. O que decide a partida (saldos, posses, baralhos, vez) é obrigatório: inventar
 * isso seria pior do que recusar. Objetos guardam o que o esquema não conhece, em vez de apagar.
 */
export const gameStateSchema: z.ZodType<GameState, unknown> = z.looseObject({
  schemaVersion: z.literal(GAME_STATE_VERSION),
  id,
  ruleset: z.looseObject({
    id: z.enum(['classica', 'rapida', 'maratona', 'personalizada']),
    name: z.string(),
    description: z.string(),
    auctionOnDecline: z.boolean(),
    buildRule: z.enum(BUILD_RULES).default('FULL_GROUP'),
    startingTitles: count.default(0),
    festival: z.boolean().default(false),
    economy: z.looseObject({
      startingCash: money,
      bankReserve: money,
      salary: money,
      bail: money,
      taxAmount: money,
      bonusAmount: money,
      mortgagePercent: count,
      redeemInterestPercent: count,
      mortgageTransferFeePercent: count,
      buildingSalePercent: count,
      monopolyRentMultiplier: count,
      housesPerHotel: z.union([z.literal(3), z.literal(4)]),
      hotelRentPercent: count,
      companyMultipliers: z.array(count),
      houseStock: count,
      hotelStock: count,
      maxJailAttempts: count,
      doublesToJail: count,
      decisionMs: count,
      auction: z.looseObject({
        openingBid: money,
        minIncrement: money,
        initialMs: count,
        extendMs: count,
        fullExtendBids: count,
        lateExtendMs: count,
      }),
    }),
  }),
  phase: z.enum([
    'WAITING_FOR_ROLL', 'JAIL_DECISION', 'WAITING_FOR_PURCHASE_DECISION', 'AUCTION', 'DEBT_RESOLUTION',
    'PROPERTY_MANAGEMENT', 'GAME_OVER',
  ]),
  turn: count,
  order: z.array(id).min(1),
  currentPlayerId: id,
  players: z.record(id, player),
  properties: z.record(id, z.looseObject({ ownerId: id.nullable(), mortgaged: z.boolean(), level: count })),
  forSale: z.array(id).default([]),
  bank: z.looseObject({ cash: money, issued: money.default(0), houses: count, hotels: count }),
  festival: id.nullable().default(null),
  decks: z.looseObject({
    OPORTUNIDADE: z.looseObject({ draw: z.array(id), discard: z.array(id) }),
    CONTRATEMPO: z.looseObject({ draw: z.array(id), discard: z.array(id) }),
  }),
  dice: dice.nullable().default(null),
  doublesCount: count.default(0),
  hasRolled: z.boolean(),
  extraRoll: z.boolean().default(false),
  turnEnding: z.boolean().default(false),
  pendingPurchase: id.nullable().default(null),
  openVisit: id.nullable().default(null),
  openFestival: z.boolean().default(false),
  auction: z
    .looseObject({
      propertyId: id,
      highestBid: z.looseObject({ playerId: id, amount: money }).nullable(),
      activeBidders: z.array(id),
      bids: count.default(0),
      timer,
    })
    .nullable()
    .default(null),
  debts: z.array(debtSchema).default([]),
  trades: z.array(tradeSchema).default([]),
  worthGoal: money.nullable().default(null),
  ending: z.looseObject({ id, votes: z.array(id).min(1) }).nullable().default(null),
  endRefusedTurn: count.nullable().default(null),
  clock: timer.nullable().default(null),
  turnTimer: timer.nullable().default(null),
  version: count,
  step: count,
  eventSeq: count,
  nextId: count,
  eliminations: count.default(0),
  startedAt: instant,
  endedAt: instant.nullable().default(null),
  result: gameResultSchema.nullable().default(null),
});

const isRecord = (value: unknown): value is StoredState => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Aplica as migrações em ordem. Partidas de antes de existir o campo de versão são a versão 1. */
export function migrateGameState(stored: StoredState, target = GAME_STATE_VERSION, migrations = MIGRATIONS): StoredState {
  const version = stored.schemaVersion ?? 1;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new UnreadableGameError(`versão do formato inválida: ${String(version)}`);
  }
  if (version > target) {
    throw new UnreadableGameError(`formato ${version}, de um servidor mais novo que este (${target})`);
  }
  let state = stored;
  for (let from = version; from < target; from++) {
    const migrate = migrations[from];
    if (!migrate) throw new UnreadableGameError(`falta a migração do formato ${from} para o ${from + 1}`);
    state = migrate(state);
  }
  return { ...state, schemaVersion: target };
}

/** Valores que dependem dos dados do jogo, e por isso não cabem em um `.default()` fixo. */
function fillFromGameData(state: StoredState): StoredState {
  const { ruleset, properties } = state;
  // Cada partida guarda a própria economia. Um parâmetro que não existia entra com o valor da Clássica, que é o do livro.
  const current = createRuleset(CLASSIC.rules).economy;
  const economy = isRecord(ruleset) && isRecord(ruleset.economy) ? ruleset.economy : null;
  const completed = economy
    ? { ...current, ...economy, auction: { ...current.auction, ...(isRecord(economy.auction) ? economy.auction : {}) } }
    : null;
  const free = Object.fromEntries(TITLES.map(({ id: title }) => [title, { ownerId: null, mortgaged: false, level: 0 }]));
  return {
    ...state,
    ...(completed ? { ruleset: { ...(ruleset as StoredState), economy: completed } } : {}),
    // Título que entrou no tabuleiro depois: livre, como qualquer outro que ninguém comprou.
    ...(isRecord(properties) ? { properties: { ...free, ...properties } } : {}),
  };
}

/**
 * Única porta entre o JSON gravado e o jogo: migra, completa, confere o formato e confere as mesmas
 * verdades que o servidor exige antes de gravar. Lança `UnreadableGameError` se algo não fechar.
 */
export function hydrateGameState(json: string): GameState {
  let stored: unknown;
  try {
    stored = JSON.parse(json);
  } catch {
    throw new UnreadableGameError('o texto gravado não é um JSON válido');
  }
  if (!isRecord(stored)) throw new UnreadableGameError('o texto gravado não é um objeto');
  const parsed = gameStateSchema.safeParse(fillFromGameData(migrateGameState(stored)));
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map(({ path, message }) => `${path.join('.')}: ${message}`);
    throw new UnreadableGameError(issues.join('; '));
  }
  const problems = violations(parsed.data);
  if (problems.length > 0) throw new UnreadableGameError(problems.slice(0, 5).join('; '));
  return parsed.data;
}

/** Um identificador que aponta para ninguém faz a própria conferência lançar erro. */
function violations(state: GameState): string[] {
  try {
    return findInvariantViolations(state);
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

const { shape } = roomSettingsSchema;
const storedSettingsSchema = z.object({
  maxPlayers: shape.maxPlayers.catch(DEFAULT_SETTINGS.maxPlayers),
  timeLimitMinutes: shape.timeLimitMinutes.catch(DEFAULT_SETTINGS.timeLimitMinutes),
  goalPercent: shape.goalPercent.catch(DEFAULT_SETTINGS.goalPercent),
  botDelayMs: shape.botDelayMs.catch(DEFAULT_SETTINGS.botDelayMs),
  botLevel: shape.botLevel.catch(DEFAULT_SETTINGS.botLevel),
  allowsSpectators: shape.allowsSpectators.catch(DEFAULT_SETTINGS.allowsSpectators),
});

/** Cada regra sozinha: uma que deixou de valer não leva as outras de volta ao padrão. */
function hydrateRules(stored: StoredState): TableRules {
  const rules: StoredState = { ...DEFAULT_SETTINGS.rules };
  for (const [rule, schema] of Object.entries(tableRulesSchema.shape)) {
    const parsed = schema.safeParse(stored[rule]);
    if (parsed.success) rules[rule] = parsed.data;
  }
  return tableRulesSchema.parse(rules);
}

/**
 * Regras da sala. Diferente da partida, aqui um valor que não existe mais volta ao padrão: ele só
 * vale para a próxima partida, e o anfitrião pode trocar no lobby.
 */
export function hydrateSettings(json: string): RoomSettings {
  const stored = JSON.parse(json) as StoredState;
  // Antes dos conjuntos de regras, a sala só escolhia entre dois modos.
  const rules = isRecord(stored.rules) ? stored.rules : { auctionOnDecline: stored.rulesetId === 'leilao' };
  return { ...storedSettingsSchema.parse(stored), rules: hydrateRules(rules) };
}
