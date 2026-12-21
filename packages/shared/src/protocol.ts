import { z } from './zod';
import { gameActionSchema } from './actions';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  PAWNS,
  PLAYER_COLORS,
  type GameEvent,
  type Pawn,
  type PlayerColor,
  type PlayerId,
  type PublicGameState,
} from './domain';

/** Sem 0/O, 1/I/L e U, que se confundem ao ditar o código por voz. */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ROOM_CODE_LENGTH = 6;
export const TIME_LIMIT_OPTIONS = [20, 30, 45, 60, 90, 120] as const;
export const NAME_MAX_LENGTH = 16;
/** Dias sem atividade até a sala ser apagada. É o padrão do servidor e o que o aviso de privacidade promete. */
export const ROOM_RETENTION_DAYS = 30;

// ---------------------------------------------------------------------------
// Mensagens do cliente
// ---------------------------------------------------------------------------

/**
 * O que é letra para o Unicode, mas não aparece (o preenchimento do alfabeto coreano, por exemplo), e acento
 * solto ou empilhado. Ninguém saberia quem é na mesa, ou um nome passaria por outro. Dois acentos além dos que
 * já fazem parte da letra são permitidos, porque há idiomas que precisam deles.
 */
const UNREADABLE = /\p{Default_Ignorable_Code_Point}|(^|[^\p{L}\p{N}\p{M}])\p{M}|\p{M}{3}/u;

export const playerNameSchema = z
  .string()
  .transform((value) => value.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(2, 'Use um apelido com pelo menos 2 letras.')
      .max(NAME_MAX_LENGTH, `Use no máximo ${NAME_MAX_LENGTH} caracteres no apelido.`)
      .regex(/^[\p{L}\p{N}\p{M} ._'-]+$/u, 'Use só letras, números e espaços no apelido.')
      .regex(/[\p{L}\p{N}]/u, 'Use pelo menos uma letra ou número no apelido.')
      .refine((name) => !UNREADABLE.test(name), 'Esse apelido tem caracteres que não aparecem direito. Digite de novo, só com letras e números.'),
  );

export const roomCodeSchema = z
  .string()
  .max(16)
  .transform((value) => value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .pipe(
    z
      .string()
      .regex(
        new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`),
        'O código tem 6 letras e números. Confira com quem convidou você.',
      ),
  );

const token = z.string().min(20).max(128);
const requestId = z.string().min(8).max(64);

export const roomSettingsSchema = z.strictObject({
  maxPlayers: z.number().int().min(MIN_PLAYERS).max(MAX_PLAYERS),
  rulesetId: z.enum(['tradicional', 'leilao']),
  timeLimitMinutes: z
    .union(TIME_LIMIT_OPTIONS.map((minutes) => z.literal(minutes)))
    .nullable(),
});
export type RoomSettings = z.infer<typeof roomSettingsSchema>;

export const DEFAULT_SETTINGS: RoomSettings = {
  maxPlayers: MAX_PLAYERS,
  rulesetId: 'tradicional',
  timeLimitMinutes: null,
};

export const createRoomSchema = z.strictObject({ name: playerNameSchema });
export const joinRoomSchema = z.strictObject({ code: roomCodeSchema, name: playerNameSchema });
export const peekRoomSchema = z.strictObject({ code: roomCodeSchema });
export const resumeRoomSchema = z.strictObject({ code: roomCodeSchema, token });
export const updatePlayerSchema = z.strictObject({
  name: playerNameSchema.optional(),
  color: z.enum(PLAYER_COLORS).optional(),
  pawn: z.enum(PAWNS).optional(),
  ready: z.boolean().optional(),
});
export const targetPlayerSchema = z.strictObject({ playerId: z.string().min(1).max(64) });
export const gameCommandSchema = z.strictObject({
  gameId: z.string().min(1).max(64),
  requestId,
  /** Passo do estado que o jogador estava vendo ao agir. */
  expectedStep: z.number().int().min(0).optional(),
  action: gameActionSchema,
});
export type GameCommand = z.infer<typeof gameCommandSchema>;
export const historySchema = z.strictObject({ beforeSeq: z.number().int().min(1) });

/** Aviso de tela quebrada, por `POST /api/client-error`. Só o erro: nada que identifique a pessoa ou a sala. */
export const CRASH_LIMITS = { message: 300, stack: 2_000 } as const;
export const crashReportSchema = z.strictObject({
  message: z.string().max(CRASH_LIMITS.message),
  stack: z.string().max(CRASH_LIMITS.stack),
});
export type CrashReport = z.infer<typeof crashReportSchema>;

// ---------------------------------------------------------------------------
// Mensagens do servidor
// ---------------------------------------------------------------------------

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'FINISHED';

export interface RoomPlayerView {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  pawn: Pawn;
  ready: boolean;
  connected: boolean;
  /** Instante (relógio do servidor) a partir do qual a ausência pode virar abandono. */
  removableAt: number | null;
}

export interface RoomView {
  code: string;
  status: RoomStatus;
  hostId: PlayerId;
  settings: RoomSettings;
  players: RoomPlayerView[];
  serverNow: number;
}

/** Prévia pública mostrada antes de entrar. Não identifica tokens nem conexões. */
export interface RoomPreview {
  code: string;
  status: RoomStatus;
  hostName: string;
  settings: RoomSettings;
  players: Pick<RoomPlayerView, 'name' | 'color' | 'pawn' | 'connected'>[];
}

export interface Session {
  room: RoomView;
  playerId: PlayerId;
  game: GameSnapshot | null;
}

/** Enviado uma única vez, só para o dono, na criação ou entrada. */
export interface NewSession extends Session {
  token: string;
}

/**
 * O que marcou a partida, escolhido pelo servidor entre todos os eventos gravados, para todo mundo ver
 * o mesmo. Nulo enquanto ela não termina, ou se não foi possível ler os eventos.
 */
export type Highlights = GameEvent[] | null;

export interface GameSnapshot {
  state: PublicGameState;
  /** Eventos mais recentes, em ordem crescente. */
  recentEvents: GameEvent[];
  highlights: Highlights;
  idleAt: IdleAt;
  serverNow: number;
}

/**
 * Instante (relógio do servidor) a partir do qual a mesa pode seguir sem a pessoa conectada que precisa agir e
 * não age. Nulo quando ninguém está sendo esperado, ou quando quem falta agir caiu: aí vale `removableAt`.
 */
export type IdleAt = number | null;

export interface GameUpdate {
  state: PublicGameState;
  events: GameEvent[];
  highlights: Highlights;
  idleAt: IdleAt;
  serverNow: number;
}

/** Por que alguém com a página aberta perdeu o lugar: o anfitrião tirou do lobby, ou a mesa cansou de esperar. */
export type RemovalReason = 'KICKED' | 'IDLE';

export type ErrorCode =
  | 'INVALID_PAYLOAD'
  | 'RATE_LIMITED'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROOM_STARTED'
  | 'NAME_TAKEN'
  | 'NAME_NOT_ALLOWED'
  | 'CHOICE_TAKEN'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'INVALID_TOKEN'
  | 'STALE_STEP'
  | 'RULE'
  | 'NOT_ALLOWED'
  | 'GAME_UNREADABLE'
  | 'INTERNAL';

export interface AckError {
  code: ErrorCode;
  message: string;
}

export type Ack<T = null> = { ok: true; data: T } | { ok: false; error: AckError };
type Reply<T = null> = (ack: Ack<T>) => void;

export interface ClientToServerEvents {
  'room:create': (payload: z.input<typeof createRoomSchema>, reply: Reply<NewSession>) => void;
  'room:peek': (payload: z.input<typeof peekRoomSchema>, reply: Reply<RoomPreview>) => void;
  'room:join': (payload: z.input<typeof joinRoomSchema>, reply: Reply<NewSession>) => void;
  'room:resume': (payload: z.input<typeof resumeRoomSchema>, reply: Reply<Session>) => void;
  'room:leave': (reply: Reply) => void;
  'room:settings': (payload: RoomSettings, reply: Reply) => void;
  'player:update': (payload: z.input<typeof updatePlayerSchema>, reply: Reply) => void;
  /** Seguir sem quem caiu ou, com a partida esperando, sem quem está parado há tempo demais. */
  'player:remove-absent': (payload: z.input<typeof targetPlayerSchema>, reply: Reply) => void;
  /** Só o anfitrião, só no lobby: tira alguém que está conectado. */
  'player:kick': (payload: z.input<typeof targetPlayerSchema>, reply: Reply) => void;
  'room:rematch': (reply: Reply) => void;
  'game:start': (reply: Reply) => void;
  'game:action': (payload: GameCommand, reply: Reply) => void;
  'game:sync': (reply: Reply<Session>) => void;
  'game:history': (payload: z.input<typeof historySchema>, reply: Reply<GameEvent[]>) => void;
}

export interface ServerToClientEvents {
  'room:update': (room: RoomView) => void;
  'game:update': (update: GameUpdate) => void;
  /** Presença durante a partida, para avisar os demais participantes. */
  'player:presence': (notice: { playerId: PlayerId; kind: 'DISCONNECTED' | 'RECONNECTED' | 'LEFT' }) => void;
  /** A mesma identidade foi aberta em outra aba ou aparelho. */
  'session:replaced': () => void;
  /** Só para quem perdeu o lugar. O token não vale mais. */
  'session:removed': (notice: { reason: RemovalReason }) => void;
}
