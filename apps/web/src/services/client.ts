import {
  REACTIONS,
  REACTION_NAMES,
  STEP_CHECKED_ACTIONS,
  type Ack,
  type AckError,
  type ClientToServerEvents,
  type GameAction,
  type GameEvent,
  type NewSession,
  type PushTarget,
  type ReactionId,
  type Replay,
  type RoomPreview,
  type RoomSettings,
  type ServerToClientEvents,
  type Session,
  type SpectatorView,
} from '@rota/shared';
import { io, type Socket } from 'socket.io-client';
import { renewIfOutdated } from './freshness';
import { createPresenceNews } from './presence';
import { isKnown, present, presentNow } from './presenter';
import { ServerClock } from './serverClock';
import { forgetSession, saveSession } from './sessionStorage';
import { announce, getState, setState, showReaction, toast, type ClientState, type LocalSession, type LocalTable, type Watching } from './store';

const REPLY_TIMEOUT_MS = 8_000;
/** Ao voltar para a página. A conexão pode ter morrido com o aparelho bloqueado, e aí cada segundo é de espera à toa. */
const WAKE_TIMEOUT_MS = 3_000;

/**
 * Começa por HTTP comum e passa para WebSocket assim que ele responde (a ordem padrão da
 * biblioteca). Ao contrário não funciona: quando a rede bloqueia WebSocket, ela não tenta o HTTP.
 */
const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();

/** Recusa do servidor ou falha de rede, com mensagem pronta para a tela. */
export class RequestError extends Error {
  readonly code: AckError['code'] | 'TIMEOUT';

  constructor(code: RequestError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

type RawEmit = { emit(event: string, ...args: unknown[]): void };

/**
 * `apply` roda no instante em que a resposta chega. Para respostas que trazem estado isso importa:
 * esperar a promessa deixaria um aviso mais novo, recebido no mesmo pacote, ser sobrescrito por elas.
 */
function request<T = null>(
  event: keyof ClientToServerEvents,
  payload?: unknown,
  apply?: (data: T) => void,
  timeoutMs = REPLY_TIMEOUT_MS,
): Promise<T> {
  if (!socket.connected) {
    return Promise.reject(new RequestError('TIMEOUT', 'Sem conexão com o servidor. Estamos tentando voltar.'));
  }
  const track = (change: number): void => setState({ requestsInFlight: getState().requestsInFlight + change });
  track(1);
  return new Promise((resolve, reject) => {
    const done = (failure: Error | null, ack: Ack<T>): void => {
      track(-1);
      if (failure) reject(new RequestError('TIMEOUT', 'O servidor demorou a responder. Confira sua conexão.'));
      else if (ack.ok) {
        apply?.(ack.data);
        resolve(ack.data);
      }
      else reject(new RequestError(ack.error.code, ack.error.message));
    };
    const target = socket.timeout(timeoutMs) as unknown as RawEmit;
    if (payload === undefined) target.emit(event, done);
    else target.emit(event, payload, done);
  });
}

// --- Hora do servidor ------------------------------------------------------------

const clock = new ServerClock();
/** Perguntas ao conectar: basta uma sem espera na rede para acertar o relógio. */
const FIRST_READS = 4;
const READ_GAP_MS = 400;
/** De quanto em quanto tempo conferir: os relógios se afastam aos poucos, e alguém pode acertar um deles. */
const READ_EVERY_MS = 60_000;

/** Aproveita a hora que veio em um aviso, e devolve a diferença mais provável. */
function hearClock(serverNow: number): number {
  clock.hear(serverNow, Date.now());
  return clock.offset;
}

/** Por fora de `request`: ninguém espera por ela, e uma demora aqui não é motivo de aviso na tela. */
function readClock(): void {
  if (!socket.connected || document.hidden) return;
  const askedAt = Date.now();
  const target = socket.timeout(REPLY_TIMEOUT_MS) as unknown as RawEmit;
  target.emit('clock:read', (failure: Error | null, ack: Ack<number>) => {
    if (failure || !ack.ok) return;
    clock.measure(askedAt, ack.data, Date.now());
    setState({ clockOffset: clock.offset });
  });
}

setInterval(readClock, READ_EVERY_MS);
document.addEventListener('visibilitychange', readClock);
socket.on('connect', () => {
  for (let i = 0; i < FIRST_READS; i++) setTimeout(readClock, i * READ_GAP_MS);
});

// --- Entrada e saída da sala ---------------------------------------------------

/** Mostra a mesa como o servidor acabou de descrever. */
function showTable({ room, game }: SpectatorView, seat: Pick<ClientState, 'session' | 'watching'>): void {
  setState({
    ...seat,
    room,
    clockOffset: hearClock(room.serverNow),
    connection: 'online',
    idleAt: game?.idleAt ?? null,
    removal: null,
  });
  if (!getState().local) presentNow(game?.state ?? null, game?.recentEvents ?? [], game?.highlights);
}

function adopt(view: Session, token: string): void {
  const { room, playerId } = view;
  const name = room.players.find((player) => player.id === playerId)?.name ?? '';
  const session: LocalSession = { code: room.code, playerId, name, token };
  saveSession(session);
  showTable(view, { session, watching: null });
}

function clearSession(): void {
  setState({ session: null, watching: null, room: null, idleAt: null, reactions: {} });
  if (!getState().local) presentNow(null, []);
}

type Payload<E extends keyof ClientToServerEvents> = Parameters<ClientToServerEvents[E]>[0];

export async function createRoom(options: Payload<'room:create'>): Promise<string> {
  const session = await request<NewSession>('room:create', options, (data) => adopt(data, data.token));
  return session.room.code;
}

export async function joinRoom(entry: Payload<'room:join'>): Promise<string> {
  const session = await request<NewSession>('room:join', entry, (data) => adopt(data, data.token));
  return session.room.code;
}

export const peekRoom = (code: string): Promise<RoomPreview> => request('room:peek', { code });

export async function resumeRoom({ code, token }: Pick<LocalSession, 'code' | 'token'>): Promise<void> {
  try {
    await request<Session>('room:resume', { code, token }, (data) => adopt(data, token));
  } catch (error) {
    const gone = error instanceof RequestError && (error.code === 'INVALID_TOKEN' || error.code === 'ROOM_NOT_FOUND');
    if (gone) {
      forgetSession(code);
      clearSession();
    } else if (error instanceof RequestError && error.code === 'GAME_UNREADABLE') {
      // Insistir não adianta, mas o lugar continua guardado: o servidor pode voltar a conseguir abrir.
      clearSession();
    }
    throw error;
  }
}

/** Só assistir. Também serve para voltar a assistir depois de uma queda. */
export async function watchRoom(watching: Watching): Promise<void> {
  await request<SpectatorView>('room:spectate', watching, (view) => showTable(view, { session: null, watching }));
}

export async function leaveRoom(): Promise<void> {
  const { session } = getState();
  if (!session) return detachRoom();
  await request('room:leave');
  forgetSession(session.code);
  clearSession();
}

/** Sai da tela sem abandonar: o token continua guardado para voltar depois. */
export function detachRoom(): void {
  const { session, watching } = getState();
  if (!session && !watching) return;
  clearSession();
  socket.disconnect().connect();
}

// --- Lobby -------------------------------------------------------------------

export const updatePlayer = (changes: Payload<'player:update'>): Promise<null> => request('player:update', changes);
export const updateSettings = (settings: RoomSettings): Promise<null> => request('room:settings', settings);
export const setBotPace = (botDelayMs: RoomSettings['botDelayMs']): Promise<null> => request('room:bot-pace', { botDelayMs });
export const setBotLevel = (botLevel: RoomSettings['botLevel']): Promise<null> => request('room:bot-level', { botLevel });
/** Nulo tira a senha. */
export const updatePassword = (password: string | null): Promise<null> => request('room:password', { password });
export const endBotsMatch = (): Promise<null> => request('game:end-bots');
export const startGame = (): Promise<null> => request('game:start');
export const rematch = (): Promise<null> => request('room:rematch');
/** Segue sem quem caiu ou parou de agir. */
export const removeAbsent = (playerId: string): Promise<null> => request('player:remove-absent', { playerId });
export const addBot = (): Promise<null> => request('room:add-bot');
/** Um bot joga por quem caiu, até a pessoa voltar. */
export const letBotPlay = (playerId: string): Promise<null> => request('player:bot-takeover', { playerId });
export const kickPlayer = (playerId: string): Promise<null> => request('player:kick', { playerId });

// --- Partida -------------------------------------------------------------------

export const react = (reaction: ReactionId): Promise<null> => request('room:react', { reaction });
/** Nulo se este servidor não envia avisos fora da tela. */
export const fetchPushKey = (): Promise<string | null> => request('push:key');
export const subscribePush = (target: PushTarget): Promise<null> => request('push:subscribe', target);
export const unsubscribePush = (endpoint: string): Promise<null> => request('push:unsubscribe', { endpoint });
export const sendLooking = (isLooking: boolean): Promise<null> => request('player:looking', { isLooking });
/** Só depois do fim. */
export const fetchReplay = (): Promise<Replay> => request('game:replay');

/** Para onde vão as intenções enquanto a partida na tela só existe aqui. */
let localAct: ((action: GameAction) => boolean) | null = null;

export function openLocalTable(local: LocalTable, act: typeof localAct = null): void {
  localAct = act;
  setState({ local: { ...local, openedAt: Date.now() + getState().clockOffset }, reactions: {}, highlights: null });
}

/** Tira da tela a partida local e volta para a da sala, se houver uma. */
export function closeLocalTable(): void {
  if (!getState().local) return;
  localAct = null;
  setState({ local: null, replay: null });
  presentNow(null, []);
  resumeCurrent();
}

/** Espera a sessão voltar depois de uma queda, por um tempo limitado. */
function whenResumed(timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = (): void => {
      if (getState().connection === 'online' && socket.connected) resolve(true);
      else if (Date.now() - started > timeoutMs) resolve(false);
      else setTimeout(check, 150);
    };
    check();
  });
}

/**
 * Envia uma intenção. Se a resposta se perder na rede, reenvia com o mesmo identificador:
 * o servidor reconhece um comando já executado e não o repete.
 */
export async function act(action: GameAction): Promise<boolean> {
  const { game } = getState();
  if (!game) return false;
  if (localAct) return localAct(action);
  const command = {
    gameId: game.id,
    requestId: newRequestId(),
    action,
    ...(STEP_CHECKED_ACTIONS.has(action.type) ? { expectedStep: game.step } : {}),
  };
  try {
    await request('game:action', command);
    return true;
  } catch (error) {
    if (error instanceof RequestError && error.code === 'TIMEOUT' && (await whenResumed(REPLY_TIMEOUT_MS))) {
      try {
        await request('game:action', command);
        return true;
      } catch (retryError) {
        return report(retryError);
      }
    }
    return report(error);
  }
}

/** crypto.randomUUID só existe em páginas seguras; pela rede local (http) usamos getRandomValues. */
function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function report(error: unknown): false {
  toast(error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.', 'error');
  return false;
}

export async function loadOlderHistory(): Promise<boolean> {
  const first = getState().history[0];
  if (!first || first.seq <= 1) return false;
  const older = await request<GameEvent[]>('game:history', { beforeSeq: first.seq });
  const known = getState().history;
  setState({ history: [...older.filter((event) => event.seq < (known[0]?.seq ?? Infinity)), ...known] });
  return older.length > 0 && older[0]!.seq > 1;
}

// --- Eventos do servidor -------------------------------------------------------

const RESUME_RETRY_MS = 3_000;
/** Uma tentativa marcada por vez: duas quedas seguidas não podem virar duas filas de pedidos. */
let resumeTimer: ReturnType<typeof setTimeout> | undefined;

/** Depois de uma queda, insiste até recuperar a sessão ou saber que ela não vale mais. */
function resumeCurrent(): void {
  clearTimeout(resumeTimer);
  const { session, watching } = getState();
  if (!socket.connected) return;
  if (!session && !watching) {
    setState({ connection: 'online' });
    return;
  }
  const attempt = session ? resumeRoom(session) : watchRoom(watching!).catch(stopWatchingIfRefused);
  attempt.catch((error: unknown) => {
    if (getState().session ?? getState().watching) resumeTimer = setTimeout(resumeCurrent, RESUME_RETRY_MS);
    else {
      setState({ connection: 'online' });
      report(error);
    }
  });
}

/** Uma recusa do servidor não muda insistindo. Rede lenta e pedidos demais, sim. */
function stopWatchingIfRefused(error: unknown): never {
  if (error instanceof RequestError && error.code !== 'TIMEOUT' && error.code !== 'RATE_LIMITED') clearSession();
  throw error;
}

/** O servidor pode recusar explicando o motivo (conexões demais na mesma rede). Queda comum não traz explicação. */
function refusalOf(error: Error): string | null {
  const { context } = error as Error & { context?: Partial<XMLHttpRequest> };
  if (context?.status !== 403) return null;
  try {
    return (JSON.parse(context.responseText ?? '') as { message?: string }).message ?? null;
  } catch {
    return null;
  }
}

socket.on('connect', () => {
  setState({ refusal: null });
  resumeCurrent();
  void renewIfOutdated();
});
socket.on('disconnect', (reason) => {
  if (getState().connection === 'replaced') return;
  setState({ connection: 'offline' });
  // Desconexão pedida pelo servidor não reconecta sozinha.
  if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 2_000);
});
socket.on('connect_error', (error) => setState({ connection: 'offline', refusal: refusalOf(error) }));

socket.on('room:update', (room) => {
  const { session, watching, local, game } = getState();
  if ((session ?? watching)?.code !== room.code) return;
  setState({ room, clockOffset: hearClock(room.serverNow) });
  if (room.status === 'LOBBY' && game && !local) presentNow(null, []);
});
socket.on('game:update', (update) => {
  const { session, watching, local } = getState();
  if (local || (!session && !watching)) return;
  setState({ clockOffset: hearClock(update.serverNow), idleAt: update.idleAt });
  present(update);
});
const presenceNews = createPresenceNews((playerId, news) => {
  // Entre a queda e o aviso, esta tela pode ter mudado de sala ou aberto um replay.
  const { room, local } = getState();
  const player = room?.players.find(({ id }) => id === playerId);
  if (!player || local) return;
  if (news === 'BACK') toast(`${player.name} voltou para a partida.`, 'success');
  else if (!player.connected) toast(`${player.name} perdeu a conexão. O lugar fica guardado.`);
});
socket.on('player:presence', ({ playerId, kind }) => {
  const { session, room, local } = getState();
  const name = room?.players.find((player) => player.id === playerId)?.name;
  if (!name || playerId === session?.playerId || local) return;
  if (kind === 'DISCONNECTED') presenceNews.dropped(playerId);
  if (kind === 'RECONNECTED') presenceNews.returned(playerId);
  if (kind === 'LEFT') {
    presenceNews.left(playerId);
    toast(`${name} saiu da sala.`);
  }
});
socket.on('player:reaction', ({ playerId, reaction }) => {
  const { room, local } = getState();
  const name = room?.players.find((player) => player.id === playerId)?.name;
  if (!name || local) return;
  showReaction(playerId, reaction);
  announce(`${name}: ${REACTION_NAMES[reaction] ?? REACTIONS[reaction]}`);
});
// Esta tela para aqui. Conectada, ela retomaria o lugar sozinha na próxima queda da rede ou do servidor, e o tiraria da
// tela em que a pessoa está jogando.
socket.on('session:replaced', () => {
  setState({ connection: 'replaced' });
  socket.disconnect();
});
socket.on('session:removed', ({ reason }) => {
  const { session, watching } = getState();
  const code = (session ?? watching)?.code;
  if (code === undefined) return;
  if (session) forgetSession(code);
  clearSession();
  setState({ removal: { code, reason } });
});

// --- Volta ao primeiro plano -----------------------------------------------------

/** Abre outra conexão já, sem esperar a próxima tentativa automática. Ao conectar, a sessão é retomada. */
const reconnectNow = (): void => void socket.disconnect().connect();

/** Aplica o retrato do servidor só se ele trouxer novidade: recomeçar a cena cortaria animações e o histórico já lido. */
function catchUp(fresh: SpectatorView): void {
  const { session, watching } = getState();
  if (!session && !watching) return;
  if (fresh.game && !isKnown(fresh.game.state)) showTable(fresh, { session, watching });
  else setState({ room: fresh.room, clockOffset: hearClock(fresh.room.serverNow), idleAt: fresh.game?.idleAt ?? null });
}

let isChecking = false;

/**
 * Com o celular bloqueado, a página congela e a conexão pode morrer sem avisar: a tela mostraria uma mesa parada
 * até alguém clicar ou o tempo de queda passar. Ao voltar, pergunta ao servidor na hora, e troca de conexão se ele
 * não responder logo.
 */
async function checkConnection(): Promise<void> {
  const { connection, session, watching } = getState();
  if (document.hidden || connection === 'replaced' || isChecking) return;
  if (!socket.connected) return reconnectNow();
  if (!session && !watching) return;
  isChecking = true;
  try {
    if (session) await request<Session>('game:sync', undefined, catchUp, WAKE_TIMEOUT_MS);
    else await request<SpectatorView>('room:spectate', watching, catchUp, WAKE_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof RequestError && error.code === 'TIMEOUT' && (getState().session ?? getState().watching)) reconnectNow();
  } finally {
    isChecking = false;
  }
}

document.addEventListener('visibilitychange', () => void checkConnection());
window.addEventListener('online', () => void checkConnection());
// O navegador guardou a página inteira e a devolveu, com a conexão já encerrada.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) void checkConnection();
});
