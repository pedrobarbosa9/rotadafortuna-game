import { z } from './zod';
import { gameActionSchema } from './actions';
import { REACTION_IDS, type ReactionId } from './reactions';
import {
  BOT_DELAY_OPTIONS,
  BOT_LEVELS,
  CRASH_LIMITS,
  GOAL_PERCENT_OPTIONS,
  NAME_MAX_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_PASSWORD,
  RULE_LIMITS,
  STARTING_TITLES_OPTIONS,
  TIME_LIMIT_OPTIONS,
} from './limits';
import { pushTargetSchema } from './push';
import type { Replay } from './replay';
import {
  BUILD_RULES,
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

/** Duas teclas diferentes podem escrever o mesmo "é". Sem isto, a senha certa seria recusada em outro aparelho. */
const samePassword = (value: string): string => value.normalize('NFC');

/** As mais comuns em português que as regras abaixo não pegam. */
const COMMON_PASSWORDS = new Set(['senha', 'senha123', 'password', 'qwerty', 'asdf', 'admin', 'teste', 'jogo', 'rota', 'fortuna', 'rotadafortuna', 'brasil', 'amor', 'abc123', '1q2w3e4r', '2580', '1122']);

/** O que alguém tentaria antes de qualquer outra coisa: "1111", "1212", "1234", "4321", "abcd", "senha". Contra isto, limite de tentativas nenhum resolve. */
function isObviousPassword(value: string): boolean {
  const text = value.toLowerCase();
  const steps = [...text].slice(1).map((letter, i) => letter.codePointAt(0)! - text.codePointAt(i)!);
  // Depois do 9, o teclado continua no 0.
  const climbs = (step: number): boolean => steps.every((item) => item === step || item === -9 * step);
  return climbs(1) || climbs(-1) || /^(.{1,2})\1+$/u.test(text) || COMMON_PASSWORDS.has(text.replace(/\s/g, ''));
}

/** Senha nova, escolhida pelo anfitrião. Recusar é melhor que consertar: ele vai ditá-la a outras pessoas. */
export const newRoomPasswordSchema = z
  .string()
  .max(4 * ROOM_PASSWORD.max, `Use no máximo ${ROOM_PASSWORD.max} caracteres na senha.`)
  .transform(samePassword)
  .pipe(
    z
      .string()
      .refine((value) => value === value.trim(), 'A senha não pode começar nem terminar com espaço.')
      .refine((value) => !/\p{Cc}/u.test(value), 'A senha tem um caractere que não aparece. Digite de novo.')
      .min(ROOM_PASSWORD.min, `Use uma senha com pelo menos ${ROOM_PASSWORD.min} caracteres.`)
      .max(ROOM_PASSWORD.max, `Use no máximo ${ROOM_PASSWORD.max} caracteres na senha.`)
      .refine((value) => !isObviousPassword(value), 'Essa senha é uma das primeiras que alguém tentaria. Escolha outra: duas palavras já bastam.'),
  );

/** Senha digitada por quem entra. Só limita o tamanho: qualquer outro defeito é uma senha incorreta. */
const typedPassword = z.string().max(4 * ROOM_PASSWORD.max, 'Senha incorreta. Confira com quem convidou você.').transform(samePassword);

const token = z.string().min(20).max(128);
const requestId = z.string().min(8).max(64);

const limited = (rule: keyof typeof RULE_LIMITS) => {
  const { min, max, step } = RULE_LIMITS[rule];
  const message = 'Um dos valores das regras está fora do limite permitido.';
  return z.number().int(message).min(min, message).max(max, message).multipleOf(step, message);
};

/** O que o anfitrião pode mudar no jogo. Quem transforma isto nos parâmetros da partida é `createRuleset`. */
export const tableRulesSchema = z.strictObject({
  startingCash: limited('startingCash'),
  salary: limited('salary'),
  bail: limited('bail'),
  /** Só no modo com tempo: a primeira decisão de cada turno. */
  decisionSeconds: limited('decisionSeconds'),
  auctionOnDecline: z.boolean(),
  buildRule: z.enum(BUILD_RULES),
  startingTitles: z.literal(STARTING_TITLES_OPTIONS),
  festival: z.boolean(),
  /** Duração do leilão sem lances. O tempo que cada lance garante acompanha este. */
  auctionSeconds: limited('auctionSeconds'),
  doublesFullGroupRent: z.boolean(),
  housesPerHotel: z.union([z.literal(3), z.literal(4)]),
  hotelRentPercent: limited('hotelRentPercent'),
  /** Sem relógio, se a mesa pode seguir sem quem está conectado e não age. Com relógio, sempre pode. */
  skipsIdle: z.boolean(),
});
export type TableRules = z.infer<typeof tableRulesSchema>;

export const roomSettingsSchema = z.strictObject({
  maxPlayers: z.number().int().min(MIN_PLAYERS).max(MAX_PLAYERS),
  timeLimitMinutes: z
    .union(TIME_LIMIT_OPTIONS.map((minutes) => z.literal(minutes)))
    .nullable(),
  /** Meta que encerra a partida. Nulo sem meta. Vale junto com o relógio: acaba no que vier antes. */
  goalPercent: z.literal(GOAL_PERCENT_OPTIONS).nullable(),
  rules: tableRulesSchema,
  /** Não é regra: muda só o ritmo dos bots. */
  botDelayMs: z.literal(BOT_DELAY_OPTIONS),
  /** Quanto os bots jogam para ganhar. Também não é regra: as jogadas permitidas são as mesmas. */
  botLevel: z.enum(BOT_LEVELS),
  /** Se quem tem o código pode só assistir. Também não é regra. */
  allowsSpectators: z.boolean(),
});
export type RoomSettings = z.infer<typeof roomSettingsSchema>;

export const botPaceSchema = roomSettingsSchema.pick({ botDelayMs: true });
export const botLevelSchema = roomSettingsSchema.pick({ botLevel: true });

export const createRoomSchema = z.strictObject({
  name: playerNameSchema,
  password: newRoomPasswordSchema.optional(),
  /** Sem isto, a sala nasce com as regras da Clássica. */
  settings: roomSettingsSchema.optional(),
});
export const joinRoomSchema = z.strictObject({ code: roomCodeSchema, name: playerNameSchema, password: typedPassword.optional() });
export const spectateSchema = z.strictObject({ code: roomCodeSchema, password: typedPassword.optional() });
export const reactionSchema = z.strictObject({ reaction: z.enum(REACTION_IDS) });
/** Se a pessoa está com a mesa na frente: aba à vista e janela em uso. */
export const lookingSchema = z.strictObject({ isLooking: z.boolean() });
export const pushEndpointSchema = pushTargetSchema.pick({ endpoint: true });
/** Nulo tira a senha. */
export const roomPasswordSchema = z.strictObject({ password: newRoomPasswordSchema.nullable() });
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
  /** Para um bot, sempre verdadeiro. */
  connected: boolean;
  isBot: boolean;
  /** É uma pessoa que sumiu, e o bot joga por ela até voltar. */
  playedByBot: boolean;
  /** Instante (relógio do servidor) a partir do qual a ausência pode virar abandono. */
  removableAt: number | null;
  /** Partidas que venceu nesta sala, de revanche em revanche. */
  wins: number;
}

export interface RoomView {
  code: string;
  status: RoomStatus;
  hostId: PlayerId;
  settings: RoomSettings;
  /** Se há senha. A senha não volta para ninguém, nem para quem a escolheu. */
  hasPassword: boolean;
  players: RoomPlayerView[];
  /** Quantas pessoas estão só assistindo. */
  spectators: number;
  /** Quando a sala abriu. As músicas se contam daqui, para a primeira tocar do começo. */
  openedAt: number;
  serverNow: number;
}

/**
 * Prévia pública mostrada antes de entrar. Não identifica tokens nem conexões. Com senha, quem só tem o código
 * não fica sabendo quem está na mesa.
 */
export type RoomPreview =
  | { code: string; status: RoomStatus; hasPassword: true; allowsSpectators: boolean }
  | {
      code: string;
      status: RoomStatus;
      hasPassword: false;
      hostName: string;
      settings: RoomSettings;
      players: Pick<RoomPlayerView, 'name' | 'color' | 'pawn' | 'connected' | 'isBot'>[];
    };

export interface Session {
  room: RoomView;
  playerId: PlayerId;
  game: GameSnapshot | null;
}

/** O que recebe quem só assiste: o mesmo que todos na mesa, sem identidade nem token. */
export type SpectatorView = Omit<Session, 'playerId'>;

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

/**
 * Por que alguém com a página aberta perdeu o lugar: o anfitrião tirou do lobby, ou a mesa cansou de esperar. Quem
 * assiste pode ainda ver a plateia ser fechada, ou a sala acabar.
 */
export type RemovalReason = 'KICKED' | 'IDLE' | 'SPECTATORS_OFF' | 'CLOSED';

export type ErrorCode =
  | 'INVALID_PAYLOAD'
  | 'RATE_LIMITED'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROOM_STARTED'
  | 'PASSWORD_REQUIRED'
  | 'WRONG_PASSWORD'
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
  /** Que horas são no servidor. A página mede a demora da resposta, e com ela acerta os relógios da tela. */
  'clock:read': (reply: Reply<number>) => void;
  'room:create': (payload: z.input<typeof createRoomSchema>, reply: Reply<NewSession>) => void;
  'room:peek': (payload: z.input<typeof peekRoomSchema>, reply: Reply<RoomPreview>) => void;
  'room:join': (payload: z.input<typeof joinRoomSchema>, reply: Reply<NewSession>) => void;
  'room:resume': (payload: z.input<typeof resumeRoomSchema>, reply: Reply<Session>) => void;
  /** Só assistir, se a sala permitir. Não ocupa lugar nem dá identidade. */
  'room:spectate': (payload: z.input<typeof spectateSchema>, reply: Reply<SpectatorView>) => void;
  /** Uma reação da lista fechada, para a mesa toda. Não é guardada. */
  'room:react': (payload: z.input<typeof reactionSchema>, reply: Reply) => void;
  /** Serve só para não avisar quem já está vendo. */
  'player:looking': (payload: z.input<typeof lookingSchema>, reply: Reply) => void;
  /** A chave pública dos avisos fora da tela, ou null se este servidor não os envia. */
  'push:key': (reply: Reply<string | null>) => void;
  'push:subscribe': (payload: z.input<typeof pushTargetSchema>, reply: Reply) => void;
  'push:unsubscribe': (payload: z.input<typeof pushEndpointSchema>, reply: Reply) => void;
  'room:leave': (reply: Reply) => void;
  'room:settings': (payload: RoomSettings, reply: Reply) => void;
  /** Só o anfitrião, só no lobby: põe, troca ou tira a senha. Quem já está na sala continua. */
  'room:password': (payload: z.input<typeof roomPasswordSchema>, reply: Reply) => void;
  /** Só o anfitrião, no lobby ou no meio da partida. O ritmo não é regra: ninguém precisa confirmar de novo. */
  'room:bot-pace': (payload: z.input<typeof botPaceSchema>, reply: Reply) => void;
  'room:bot-level': (payload: z.input<typeof botLevelSchema>, reply: Reply) => void;
  'player:update': (payload: z.input<typeof updatePlayerSchema>, reply: Reply) => void;
  /** Seguir sem quem caiu ou, com a partida esperando, sem quem está parado há tempo demais. */
  'player:remove-absent': (payload: z.input<typeof targetPlayerSchema>, reply: Reply) => void;
  /** Só o anfitrião, só no lobby: tira alguém que está conectado. */
  'player:kick': (payload: z.input<typeof targetPlayerSchema>, reply: Reply) => void;
  /** Só o anfitrião, só no lobby: um bot ocupa um lugar livre. Sai como qualquer pessoa, por `player:kick`. */
  'room:add-bot': (reply: Reply) => void;
  /** Um bot joga por quem caiu, até a pessoa voltar. Vale o mesmo prazo de seguir sem ela. */
  'player:bot-takeover': (payload: z.input<typeof targetPlayerSchema>, reply: Reply) => void;
  'room:rematch': (reply: Reply) => void;
  'game:start': (reply: Reply) => void;
  'game:action': (payload: GameCommand, reply: Reply) => void;
  /** Quem já saiu da partida pede o fim quando só restam bots em jogo. */
  'game:end-bots': (reply: Reply) => void;
  'game:sync': (reply: Reply<Session>) => void;
  'game:history': (payload: z.input<typeof historySchema>, reply: Reply<GameEvent[]>) => void;
  /** A partida terminada, para rever passo a passo. */
  'game:replay': (reply: Reply<Replay>) => void;
}

export interface ServerToClientEvents {
  'room:update': (room: RoomView) => void;
  'game:update': (update: GameUpdate) => void;
  /** Presença durante a partida, para avisar os demais participantes. */
  'player:presence': (notice: { playerId: PlayerId; kind: 'DISCONNECTED' | 'RECONNECTED' | 'LEFT' }) => void;
  'player:reaction': (notice: { playerId: PlayerId; reaction: ReactionId }) => void;
  /** A mesma identidade foi aberta em outra aba ou aparelho. */
  'session:replaced': () => void;
  /** Só para quem perdeu o lugar. O token não vale mais. */
  'session:removed': (notice: { reason: RemovalReason }) => void;
}
