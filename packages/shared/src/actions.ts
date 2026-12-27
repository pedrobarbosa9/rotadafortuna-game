import { z } from './zod';

const id = z.string().min(1).max(64);
const money = z.number().int().min(0).max(1_000_000_000);

const tradeSideSchema = z.strictObject({
  cash: money,
  propertyIds: z.array(id).max(28),
  cardIds: z.array(id).max(4),
});

/** Intenções que um jogador pode enviar. Nenhuma delas carrega resultado, preço ou saldo. */
export const gameActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ROLL') }),
  z.strictObject({ type: z.literal('PAY_BAIL') }),
  z.strictObject({ type: z.literal('USE_JAIL_PASS') }),
  z.strictObject({ type: z.literal('BUY') }),
  z.strictObject({ type: z.literal('DECLINE_PURCHASE') }),
  z.strictObject({ type: z.literal('END_TURN') }),
  z.strictObject({ type: z.literal('BID'), amount: money }),
  z.strictObject({ type: z.literal('PASS_BID') }),
  z.strictObject({ type: z.literal('BUILD'), propertyId: id }),
  z.strictObject({ type: z.literal('SELL_BUILDING'), propertyId: id }),
  z.strictObject({ type: z.literal('LIQUIDATE_GROUP'), groupId: id }),
  z.strictObject({ type: z.literal('MORTGAGE'), propertyId: id }),
  z.strictObject({ type: z.literal('REDEEM'), propertyId: id }),
  z.strictObject({ type: z.literal('PAY_DEBT') }),
  /** Vende e hipoteca o que faltar, na ordem das regras, e paga. */
  z.strictObject({ type: z.literal('RAISE_AND_PAY') }),
  z.strictObject({ type: z.literal('DECLARE_BANKRUPTCY') }),
  z.strictObject({
    type: z.literal('PROPOSE_TRADE'),
    toId: id,
    offer: tradeSideSchema,
    request: tradeSideSchema,
    /** Quem vai receber título hipotecado precisa declarar ciência da taxa e do resgate. */
    acknowledgeMortgages: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('ACCEPT_TRADE'),
    tradeId: id,
    acknowledgeMortgages: z.boolean(),
  }),
  z.strictObject({ type: z.literal('DECLINE_TRADE'), tradeId: id }),
  z.strictObject({ type: z.literal('CANCEL_TRADE'), tradeId: id }),
  /** Põe ou tira a placa "Vende-se" de um título próprio. */
  z.strictObject({ type: z.literal('SET_FOR_SALE'), propertyId: id, isOn: z.boolean() }),
  /** Dá a festa em um título próprio, depois de parar na Praça Livre. */
  z.strictObject({ type: z.literal('START_FESTIVAL'), propertyId: id }),
  z.strictObject({ type: z.literal('PROPOSE_END') }),
  /** Diz a que proposta responde: um clique que chega tarde não pode valer para a seguinte. */
  z.strictObject({ type: z.literal('ANSWER_END'), proposalId: id, agrees: z.boolean() }),
]);

export type GameAction = z.infer<typeof gameActionSchema>;
export type GameActionType = GameAction['type'];
