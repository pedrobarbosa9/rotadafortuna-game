import {
  STEP_CHECKED_ACTIONS,
  type Ack,
  type AckError,
  type ClientToServerEvents,
  type GameAction,
  type GameEvent,
  type NewSession,
  type RoomPreview,
  type RoomSettings,
  type ServerToClientEvents,
  type Session,
} from '@rota/shared';
import { io, type Socket } from 'socket.io-client';
import { isKnown, present, presentNow } from './presenter';
import { forgetSession, saveSession } from './sessionStorage';
import { getState, setState, toast, type LocalSession } from './store';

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

// --- Entrada e saída da sala ---------------------------------------------------

function adopt(session: Session, token: string): void {
  const { room, playerId, game } = session;
  const name = room.players.find((player) => player.id === playerId)?.name ?? '';
  const local: LocalSession = { code: room.code, playerId, name, token };
  saveSession(local);
  setState({
    session: local,
    room,
    clockOffset: room.serverNow - Date.now(),
    connection: 'online',
    idleAt: game?.idleAt ?? null,
    removal: null,
  });
  presentNow(game?.state ?? null, game?.recentEvents ?? [], game?.highlights);
}

function clearSession(): void {
  setState({ session: null, room: null, idleAt: null });
  presentNow(null, []);
}

export async function createRoom(name: string): Promise<string> {
  const session = await request<NewSession>('room:create', { name }, (data) => adopt(data, data.token));
  return session.room.code;
}

export async function joinRoom(code: string, name: string): Promise<string> {
  const session = await request<NewSession>('room:join', { code, name }, (data) => adopt(data, data.token));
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

export async function leaveRoom(): Promise<void> {
  const { session } = getState();
  if (!session) return;
  await request('room:leave');
  forgetSession(session.code);
  clearSession();
}

/** Sai da tela sem abandonar: o token continua guardado para voltar depois. */
export function detachRoom(): void {
  if (!getState().session) return;
  clearSession();
  socket.disconnect().connect();
}

// --- Lobby -------------------------------------------------------------------

export const updatePlayer = (
  changes: Parameters<ClientToServerEvents['player:update']>[0],
): Promise<null> => request('player:update', changes);
export const updateSettings = (settings: RoomSettings): Promise<null> => request('room:settings', settings);
export const startGame = (): Promise<null> => request('game:start');
export const rematch = (): Promise<null> => request('room:rematch');
/** Segue sem quem caiu ou parou de agir. */
export const removeAbsent = (playerId: string): Promise<null> => request('player:remove-absent', { playerId });
export const kickPlayer = (playerId: string): Promise<null> => request('player:kick', { playerId });

// --- Partida -------------------------------------------------------------------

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

/** Depois de uma queda, insiste até recuperar a sessão ou saber que ela não vale mais. */
function resumeCurrent(): void {
  const { session } = getState();
  if (!socket.connected) return;
  if (!session) {
    setState({ connection: 'online' });
    return;
  }
  resumeRoom(session).catch((error: unknown) => {
    if (getState().session) setTimeout(resumeCurrent, RESUME_RETRY_MS);
    else {
      setState({ connection: 'online' });
      report(error);
    }
  });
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
});
socket.on('disconnect', (reason) => {
  if (getState().connection === 'replaced') return;
  setState({ connection: 'offline' });
  // Desconexão pedida pelo servidor não reconecta sozinha.
  if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 2_000);
});
socket.on('connect_error', (error) => setState({ connection: 'offline', refusal: refusalOf(error) }));

socket.on('room:update', (room) => {
  const { session } = getState();
  if (!session || session.code !== room.code) return;
  setState({ room, clockOffset: room.serverNow - Date.now() });
  if (room.status === 'LOBBY' && getState().game) presentNow(null, []);
});
socket.on('game:update', (update) => {
  if (!getState().session) return;
  setState({ clockOffset: update.serverNow - Date.now(), idleAt: update.idleAt });
  present(update);
});
socket.on('player:presence', ({ playerId, kind }) => {
  const { session, room } = getState();
  const name = room?.players.find((player) => player.id === playerId)?.name;
  if (!name || playerId === session?.playerId) return;
  if (kind === 'DISCONNECTED') toast(`${name} perdeu a conexão. A vez dessa pessoa fica em espera.`);
  if (kind === 'RECONNECTED') toast(`${name} voltou para a partida.`, 'success');
  if (kind === 'LEFT') toast(`${name} saiu da sala.`);
});
socket.on('session:replaced', () => setState({ connection: 'replaced' }));
socket.on('session:removed', ({ reason }) => {
  const { session } = getState();
  if (!session) return;
  forgetSession(session.code);
  clearSession();
  setState({ removal: { code: session.code, reason } });
});

// --- Volta ao primeiro plano -----------------------------------------------------

/** Abre outra conexão já, sem esperar a próxima tentativa automática. Ao conectar, a sessão é retomada. */
const reconnectNow = (): void => void socket.disconnect().connect();

/** Aplica o retrato do servidor só se ele trouxer novidade: recomeçar a cena cortaria animações e o histórico já lido. */
function catchUp(fresh: Session): void {
  const { session } = getState();
  if (!session) return;
  if (fresh.game && !isKnown(fresh.game.state)) adopt(fresh, session.token);
  else setState({ room: fresh.room, clockOffset: fresh.room.serverNow - Date.now(), idleAt: fresh.game?.idleAt ?? null });
}

let isChecking = false;

/**
 * Com o celular bloqueado, a página congela e a conexão pode morrer sem avisar: a tela mostraria uma mesa parada
 * até alguém clicar ou o tempo de queda passar. Ao voltar, pergunta ao servidor na hora, e troca de conexão se ele
 * não responder logo.
 */
async function checkConnection(): Promise<void> {
  const { connection, session } = getState();
  if (document.hidden || connection === 'replaced' || isChecking) return;
  if (!socket.connected) return reconnectNow();
  if (!session) return;
  isChecking = true;
  try {
    await request<Session>('game:sync', undefined, catchUp, WAKE_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof RequestError && error.code === 'TIMEOUT' && getState().session) reconnectNow();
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
