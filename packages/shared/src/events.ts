import { z } from 'zod';
import type { GameEventBody, GameEventType } from './domain';

/**
 * Contrato dos eventos gravados. Eles são lidos por versões do jogo que ainda não existiam quando foram escritos: o
 * histórico, os destaques da vitória e as estatísticas dependem disso. Este arquivo não vai para a página, que recebe
 * os eventos já conferidos pelo servidor.
 */

/** Versão em que os eventos são gravados. Sobe quando a forma de algum muda; os de antes do campo existir são a 1. */
export const EVENT_VERSION = 6;

type StoredEvent = Record<string, unknown>;
/** `EVENT_MIGRATIONS[n]` leva um evento da versão n para a n + 1. Quem não mudou volta como veio. */
type EventMigrations = Record<number, (event: StoredEvent) => StoredEvent>;
const EVENT_MIGRATIONS: EventMigrations = {
  // Entraram a proposta de encerrar e o fim por acordo. Nada do que já existia mudou.
  1: (event) => event,
  // Entrou o fim pela meta de patrimônio.
  2: (event) => event,
  // Entraram o prêmio da Praça Livre (`SQUARE_PRIZE`) e o sorteio de títulos do começo (`TITLES_DEALT` e `DEAL_BALANCE`), a
  // festa que muda de grupo (`FESTIVAL_STARTED` e `inFestival` na cobrança), e o fim do
  // leilão passou a dizer se foi antes do relógio.
  3: (event) => event,
  // Entrou a placa "Vende-se" (`PUT_UP_FOR_SALE`).
  4: (event) => event,
  // A festa passou a ser dada por quem para na Praça Livre (`PARTY_STARTED`). `FESTIVAL_STARTED` e `SQUARE_PRIZE` não
  // acontecem mais, e continuam aqui para o histórico de antes ser lido.
  5: (event) => event,
};

const id = z.string().min(1);
const count = z.number().int().min(0);
const money = count;

export const moneyReasonSchema = z.enum([
  'SALARY', 'PURCHASE', 'AUCTION', 'RENT', 'TAX', 'BONUS', 'CARD', 'BAIL', 'SQUARE_PRIZE', 'DEAL_BALANCE', 'BUILD', 'BUILDING_SALE',
  'MORTGAGE', 'REDEEM', 'TRADE', 'TRANSFER_FEE', 'BANKRUPTCY',
]);

const tradeSideSchema = z.looseObject({ cash: money, propertyIds: z.array(id), cardIds: z.array(id) });

export const tradeSchema = z.looseObject({
  id,
  fromId: id,
  toId: id,
  offer: tradeSideSchema,
  request: tradeSideSchema,
  mortgagedIds: z.array(id).default([]),
});

export const debtSchema = z.looseObject({
  id,
  debtorId: id,
  creditorId: id,
  amount: money,
  reason: moneyReasonSchema,
  propertyId: id.optional(),
  awaitingDebtor: z.boolean(),
  inFestival: z.boolean().optional(),
  onPaid: z.literal('RELEASE_FROM_JAIL').optional(),
});

export const gameResultSchema = z.looseObject({
  winnerId: id,
  reason: z.enum(['LAST_STANDING', 'TIME_UP', 'AGREEMENT', 'GOAL']),
  standings: z.array(
    z.looseObject({
      playerId: id,
      place: count,
      netWorth: z.number().int(),
      cash: money,
      lands: count,
      companies: count,
      houses: count,
      hotels: count,
    }),
  ),
});

const event = <T extends GameEventType, S extends z.ZodRawShape>(type: T, shape: S) => z.looseObject({ type: z.literal(type), ...shape });
const byPlayer = { playerId: id };
const byPlayerOnTitle = { playerId: id, propertyId: id };

/** Um esquema por tipo. Criou um evento em `GameEventBody`, o compilador cobra o dele aqui. */
export const EVENT_SCHEMAS = {
  GAME_STARTED: event('GAME_STARTED', { order: z.array(id), startingCash: money }),
  TITLES_DEALT: event('TITLES_DEALT', { ...byPlayer, propertyIds: z.array(id) }),
  TURN_STARTED: event('TURN_STARTED', { ...byPlayer, turn: count }),
  PARTY_STARTED: event('PARTY_STARTED', byPlayerOnTitle),
  FESTIVAL_STARTED: event('FESTIVAL_STARTED', { groupId: id, turns: count }),
  TURN_TIMED_OUT: event('TURN_TIMED_OUT', byPlayer),
  DICE_ROLLED: event('DICE_ROLLED', {
    ...byPlayer,
    dice: z.tuple([z.number().int().min(1).max(6), z.number().int().min(1).max(6)]),
    purpose: z.enum(['MOVE', 'JAIL']),
    doublesCount: count,
  }),
  PLAYER_MOVED: event('PLAYER_MOVED', { ...byPlayer, from: count, to: count, mode: z.enum(['FORWARD', 'BACKWARD', 'DIRECT']) }),
  MONEY: event('MONEY', { from: id, to: id, amount: money, reason: moneyReasonSchema, propertyId: id.optional(), inFestival: z.boolean().optional() }),
  PROPERTY_BOUGHT: event('PROPERTY_BOUGHT', { ...byPlayerOnTitle, price: money }),
  PURCHASE_DECLINED: event('PURCHASE_DECLINED', byPlayerOnTitle),
  RENT_SKIPPED: event('RENT_SKIPPED', { ...byPlayerOnTitle, ownerId: id }),
  CARD_DRAWN: event('CARD_DRAWN', { ...byPlayer, cardId: id }),
  JAILED: event('JAILED', { ...byPlayer, reason: z.enum(['SPACE', 'DOUBLES', 'CARD']) }),
  JAIL_ROLL_FAILED: event('JAIL_ROLL_FAILED', { ...byPlayer, attempts: count }),
  RELEASED: event('RELEASED', { ...byPlayer, method: z.enum(['BAIL', 'DOUBLES', 'CARD']) }),
  BUILT: event('BUILT', { ...byPlayerOnTitle, level: count }),
  BUILDING_SOLD: event('BUILDING_SOLD', { ...byPlayerOnTitle, level: count }),
  GROUP_LIQUIDATED: event('GROUP_LIQUIDATED', { ...byPlayer, groupId: id, amount: money }),
  MORTGAGED: event('MORTGAGED', byPlayerOnTitle),
  REDEEMED: event('REDEEMED', byPlayerOnTitle),
  AUCTION_STARTED: event('AUCTION_STARTED', { propertyId: id }),
  BID_PLACED: event('BID_PLACED', { ...byPlayerOnTitle, amount: money }),
  BID_PASSED: event('BID_PASSED', byPlayerOnTitle),
  AUCTION_WON: event('AUCTION_WON', { ...byPlayerOnTitle, amount: money, isEarly: z.boolean().optional() }),
  AUCTION_UNSOLD: event('AUCTION_UNSOLD', { propertyId: id, isEarly: z.boolean().optional() }),
  PUT_UP_FOR_SALE: event('PUT_UP_FOR_SALE', byPlayerOnTitle),
  TRADE_PROPOSED: event('TRADE_PROPOSED', { trade: tradeSchema }),
  TRADE_ACCEPTED: event('TRADE_ACCEPTED', { trade: tradeSchema }),
  TRADE_CLOSED: event('TRADE_CLOSED', { trade: tradeSchema, outcome: z.enum(['DECLINED', 'CANCELED', 'INVALIDATED']) }),
  END_PROPOSED: event('END_PROPOSED', byPlayer),
  END_ANSWERED: event('END_ANSWERED', { ...byPlayer, agrees: z.boolean() }),
  DEBT_PENDING: event('DEBT_PENDING', { debt: debtSchema }),
  PLAYER_ELIMINATED: event('PLAYER_ELIMINATED', {
    ...byPlayer,
    status: z.enum(['BANKRUPT', 'ABANDONED']),
    creditorId: id,
    cash: money,
    propertyIds: z.array(id),
    buildingsValue: money,
    cardIds: z.array(id),
  }),
  BOT_CONTROL: event('BOT_CONTROL', { ...byPlayer, isOn: z.boolean() }),
  GAME_OVER: event('GAME_OVER', { result: gameResultSchema }),
} satisfies { [T in GameEventType]: z.ZodType<Extract<GameEventBody, { type: T }>> };

export const gameEventBodySchema: z.ZodType<GameEventBody, unknown> = z.discriminatedUnion(
  'type',
  Object.values(EVENT_SCHEMAS) as unknown as [(typeof EVENT_SCHEMAS)['MONEY'], ...(typeof EVENT_SCHEMAS)['MONEY'][]],
);

const isRecord = (value: unknown): value is StoredEvent => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Como o evento vai para o banco. */
export const toStoredEvent = (body: GameEventBody): string => JSON.stringify({ ...body, v: EVENT_VERSION });

/** O evento, já na forma de hoje, ou por que ele não pode ser lido. Nunca lança erro: um evento perdido não vale uma partida. */
export function readStoredEvent(
  payload: string,
  target = EVENT_VERSION,
  migrations = EVENT_MIGRATIONS,
): { event: GameEventBody; problem: null } | { event: null; problem: string } {
  const refuse = (problem: string): { event: null; problem: string } => ({ event: null, problem });
  let stored: unknown;
  try {
    stored = JSON.parse(payload);
  } catch {
    return refuse('o texto gravado não é um JSON válido');
  }
  if (!isRecord(stored)) return refuse('o texto gravado não é um objeto');
  const { v = 1, ...body } = stored;
  const type = typeof body.type === 'string' ? body.type.slice(0, 40) : 'sem tipo';
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return refuse(`${type}: versão inválida`);
  if (v > target) return refuse(`${type}: versão ${v}, de um servidor mais novo que este (${target})`);
  let event: StoredEvent = body;
  for (let from = v; from < target; from++) {
    const migrate = migrations[from];
    if (!migrate) return refuse(`${type}: falta a migração da versão ${from} para a ${from + 1}`);
    event = migrate(event);
  }
  if (!Object.hasOwn(EVENT_SCHEMAS, String(event.type))) return refuse(`${type}: tipo desconhecido`);
  const parsed = gameEventBodySchema.safeParse(event);
  if (parsed.success) return { event: parsed.data, problem: null };
  // Só o caminho e a regra que falhou: o valor gravado não interessa ao log.
  const issues = parsed.error.issues.slice(0, 3).map(({ path, message }) => `${path.join('.')}: ${message}`);
  return refuse(`${type}: ${issues.join('; ')}`);
}
