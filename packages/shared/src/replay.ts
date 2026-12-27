import { z } from './zod';
import { gameActionSchema } from './actions';
import { MAX_PLAYERS, MIN_PLAYERS, PAWNS, PLAYER_COLORS } from './domain';
import { NAME_MAX_LENGTH } from './limits';
import { tableRulesSchema } from './protocol';

export const REPLAY_FORMAT = 'rota-da-fortuna/replay';
export const REPLAY_VERSION = 1;

/** Vira chave de objeto quando a partida é refeita: nada de `__proto__` em um arquivo de fora. */
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const instant = z.number().int().min(0);
/** Os números sorteados, na ordem em que as regras os pediram. São eles que tornam a repetição exata. */
const draws = z.array(z.number().int().min(0).max(1_000)).max(400);

/** O que o servidor faz sem ninguém pedir. Espelha `SystemAction`, do mecanismo de regras. */
export const systemActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ABANDON'), playerId: id }),
  z.strictObject({ type: z.literal('AUCTION_TIMEOUT') }),
  z.strictObject({ type: z.literal('TURN_TIMEOUT') }),
  z.strictObject({ type: z.literal('TIME_UP') }),
  z.strictObject({ type: z.literal('SET_TIMERS'), clockRunning: z.boolean(), auctionRunning: z.boolean() }),
  z.strictObject({ type: z.literal('BOT_CONTROL'), playerId: id, isOn: z.boolean() }),
]);

const moment = {
  at: instant,
  draws,
  /** Os relógios tinham parado neste instante sem jogada nenhuma: o servidor saiu do ar ou o computador dormiu. */
  pausedAt: instant.optional(),
};

/** Uma transição da partida: quem agiu, o quê, quando e o que foi sorteado. */
export const replayStepSchema = z.union([
  z.strictObject({ by: id, action: gameActionSchema, ...moment }),
  z.strictObject({ by: z.null(), action: systemActionSchema, ...moment }),
]);
export type ReplayStep = z.infer<typeof replayStepSchema>;

/** Por que um replay com uma regra que saiu do jogo não abre, para dizer a quem o abriu. */
export const RETIRED_RULE = 'Esta partida usou uma regra que saiu do jogo: o prêmio da Praça Livre ou a festa sorteada. Não dá mais para revê-la.';

/** O campo do prêmio existiu enquanto a festa era sorteada: é ele que diz de que festa a partida fala. */
function dropRetiredRules(rules: unknown, context: z.RefinementCtx): unknown {
  if (typeof rules !== 'object' || rules === null || !('squarePrize' in rules)) return rules;
  const { squarePrize, ...kept } = rules;
  if (squarePrize !== false || ('festival' in kept && kept.festival === true)) context.addIssue({ code: 'custom', message: RETIRED_RULE });
  return kept;
}

export const replayStartSchema = z.strictObject({
  /** As partidas gravadas antes de haver estas escolhas não têm os campos: entram com o que valia. */
  rules: z.preprocess(dropRetiredRules, tableRulesSchema.extend({
    buildRule: tableRulesSchema.shape.buildRule.default('FULL_GROUP'),
    startingTitles: tableRulesSchema.shape.startingTitles.default(0),
    festival: tableRulesSchema.shape.festival.default(false),
  })),
  timeLimitMs: z.number().int().positive().nullable(),
  /** As partidas gravadas antes de haver meta não têm o campo. */
  worthGoal: z.number().int().positive().nullable().default(null),
  players: z
    .array(z.strictObject({ id, name: z.string().min(1).max(NAME_MAX_LENGTH), color: z.enum(PLAYER_COLORS), pawn: z.enum(PAWNS) }))
    .min(MIN_PLAYERS)
    .max(MAX_PLAYERS),
  at: instant,
  draws,
});
export type ReplayStart = z.infer<typeof replayStartSchema>;

/** Uma partida inteira, para refazer passo a passo com as mesmas regras. Só sai do servidor depois do fim. */
export const replaySchema = z.strictObject({
  format: z.literal(REPLAY_FORMAT),
  version: z.literal(REPLAY_VERSION),
  id,
  start: replayStartSchema,
  steps: z.array(replayStepSchema).max(50_000),
  /** Como ela terminou de verdade. Se a repetição acabar diferente, as regras mudaram desde então. */
  end: z.strictObject({ version: z.number().int().positive(), winnerId: id }),
});
export type Replay = z.infer<typeof replaySchema>;
