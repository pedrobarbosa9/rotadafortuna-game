import { PAWNS, PLAYER_COLORS, REACTION_IDS, roomSettingsSchema, type ServerToClientEvents } from '@rota/shared';
import { gameEventBodySchema } from '@rota/shared/events';
import { z } from 'zod';
import { gameStateSchema } from '../src/database/gameState';

const id = z.string().min(1);
const instant = z.number();
const deckCount = z.strictObject({ draw: z.number().int().min(0), discard: z.number().int().min(0) });

/** Estado público: o mesmo formato do gravado, com a contagem das cartas no lugar da ordem delas, que é segredo. */
const publicStateSchema = z.looseObject({ decks: z.strictObject({ OPORTUNIDADE: deckCount, CONTRATEMPO: deckCount }) }).superRefine((state, context) => {
  const empty = { draw: [], discard: [] };
  const parsed = gameStateSchema.safeParse({ ...state, decks: { OPORTUNIDADE: empty, CONTRATEMPO: empty } });
  for (const { path, message } of parsed.error?.issues ?? []) context.addIssue({ code: 'custom', path: [...path], message });
});

const eventSchema = z.looseObject({ seq: z.number().int().min(1), at: instant }).and(gameEventBodySchema);

const roomViewSchema = z.strictObject({
  code: z.string().length(6),
  status: z.enum(['LOBBY', 'PLAYING', 'FINISHED']),
  hostId: id,
  settings: roomSettingsSchema,
  hasPassword: z.boolean(),
  openedAt: instant,
  players: z.array(
    z.strictObject({
      id,
      name: z.string(),
      color: z.enum(PLAYER_COLORS),
      pawn: z.enum(PAWNS),
      ready: z.boolean(),
      connected: z.boolean(),
      isBot: z.boolean(),
      playedByBot: z.boolean(),
      removableAt: instant.nullable(),
      wins: z.number().int().min(0),
    }),
  ),
  spectators: z.number().int().min(0).max(10),
  serverNow: instant,
});

/**
 * O que cada aviso do servidor pode levar. Os objetos nossos são estritos: um campo a mais, que pode ser um segredo,
 * também reprova. O compilador cobra um esquema por evento, e o `TestClient` confere tudo o que recebe.
 */
export const SERVER_EVENT_SCHEMAS = {
  'room:update': z.tuple([roomViewSchema]),
  'game:update': z.tuple([
    z.strictObject({
      state: publicStateSchema,
      events: z.array(eventSchema),
      highlights: z.array(eventSchema).nullable(),
      idleAt: instant.nullable(),
      serverNow: instant,
    }),
  ]),
  'player:presence': z.tuple([z.strictObject({ playerId: id, kind: z.enum(['DISCONNECTED', 'RECONNECTED', 'LEFT']) })]),
  'player:reaction': z.tuple([z.strictObject({ playerId: id, reaction: z.enum(REACTION_IDS) })]),
  'session:replaced': z.tuple([]),
  'session:removed': z.tuple([z.strictObject({ reason: z.enum(['KICKED', 'IDLE', 'SPECTATORS_OFF', 'CLOSED']) })]),
} satisfies Record<keyof ServerToClientEvents, z.ZodType>;

/** O que há de errado com um aviso recebido, ou null. */
export function problemWith(event: string, args: unknown[]): string | null {
  if (!Object.hasOwn(SERVER_EVENT_SCHEMAS, event)) return `${event}: aviso sem esquema`;
  const parsed = SERVER_EVENT_SCHEMAS[event as keyof ServerToClientEvents].safeParse(args);
  return parsed.success ? null : `${event}: ${z.prettifyError(parsed.error)}`;
}
