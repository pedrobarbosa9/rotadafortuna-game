import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  replayStartSchema,
  replayStepSchema,
  STEP_CHECKED_ACTIONS,
  type Ack,
  type ClientToServerEvents,
  type GameAction,
  type GameEvent,
  type GameState,
  type GameUpdate,
  type Highlights,
  type NewSession,
  type PlayerState,
  type PublicGameState,
  type RoomSettings,
  type RoomView,
  type ServerToClientEvents,
  type Session,
  type TableRules,
} from '@rota/shared';
import { DEFAULT_SETTINGS, applyReplayStep, startReplay, type Rng } from '@rota/game-engine';
import { readStoredEvent } from '@rota/shared/events';
import { io, type Socket } from 'socket.io-client';
import { startServer, type RunningServer } from '../src/app';
import type { PushSender } from '../src/services/push';
import { ROOT, loadConfig, type ServerConfig } from '../src/config';
import { cryptoRng } from '../src/services/identity';
import { auditDatabase } from './audit';
import { problemWith } from './serverEvents';
import { dropDatabase, migrate, openDatabase } from './testDatabase';
import { UnreliableDatabase } from './unreliableRepository';

/** Faces de dado a usar nas próximas rolagens. Vazia, vale o sorteio de verdade. */
export class LoadedDice {
  private faces: number[] = [];

  next(...faces: number[]): void {
    this.faces.push(...faces);
  }

  /** De onde vem o que ninguém combinou. Um teste que joga partidas inteiras troca por um sorteio repetível. */
  source: Rng = cryptoRng;
  readonly rng = {
    int: (maxExclusive: number): number => {
      const face = maxExclusive === 6 ? this.faces.shift() : undefined;
      return face === undefined ? this.source.int(maxExclusive) : face - 1;
    },
  };
}

/**
 * O programa como roda de verdade, em outro processo. `preload` é código a mais, só do teste. O Windows não entrega
 * sinais a um processo filho: aqui eles chegam por mensagem, e viram o sinal lá dentro.
 */
export function spawnServer(databaseFile: string, preload = "process.on('message',(signal)=>process.emit(signal))"): ChildProcess {
  return spawn(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${preload}`, 'src/index.ts'], {
    cwd: resolve(ROOT, 'apps/server'),
    env: { ...process.env, PORT: '0', DATABASE_URL: `file:${databaseFile}`, LOG_FORMAT: 'json' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
}

export class TestServer {
  readonly dice = new LoadedDice();
  readonly database = new UnreliableDatabase();
  /** Quanto das esperas dos bots vale aqui. Zero: eles jogam assim que podem. */
  botPace = 0;
  /** Quem entrega avisos fora da tela. Sem ele, o servidor não os oferece. */
  pushSender: PushSender | undefined;
  private readonly folder = mkdtempSync(join(tmpdir(), 'rota-'));
  private readonly clients: TestClient[] = [];
  /** Avisos do servidor fora do formato, de qualquer cliente. */
  private readonly malformed: string[] = [];
  private server!: RunningServer;
  readonly databaseFile = join(this.folder, 'teste.db');

  constructor(private readonly overrides: Partial<ServerConfig> = {}) {
    migrate(this.databaseFile);
  }

  get port(): number {
    return this.server.port;
  }

  async start(): Promise<this> {
    const config = loadConfig({ PORT: '0', RATE_LIMIT_FACTOR: '100' });
    this.server = await startServer(
      { ...config, databaseFile: this.databaseFile, ...this.overrides },
      { rng: this.dice.rng, wrapRepository: this.database.wrap, botPace: this.botPace, ...(this.pushSender ? { pushSender: this.pushSender } : {}) },
    );
    return this;
  }

  connectedMembers(): number {
    return this.server.connectedMembers();
  }

  openConnections(): number {
    return this.server.openConnections();
  }

  sweep(): Promise<void> {
    return this.server.sweep();
  }

  /** Faz a sala, com as partidas dela, parecer parada desde então. */
  ageRoom(code: string, hours: number): void {
    const db = openDatabase(this.databaseFile);
    const since = new Date(Date.now() - hours * 3_600_000).toISOString();
    db.run('UPDATE Room SET updatedAt = ? WHERE code = ?', since, code);
    db.run('UPDATE Game SET updatedAt = ? WHERE roomId = (SELECT id FROM Room WHERE code = ?)', since, code);
    db.close();
  }

  /** Desliga sem apagar nada; `start` religa com o mesmo banco. */
  close(): Promise<void> {
    return this.server.close();
  }

  /** O texto gravado da partida. Só para testes com uma partida. */
  savedJson(): string {
    const db = openDatabase(this.databaseFile, true);
    const row = db.get('SELECT state FROM Game') as { state: string };
    db.close();
    return row.state;
  }

  savedGame(): GameState {
    return JSON.parse(this.savedJson()) as GameState;
  }

  /** Troca o texto gravado, com o servidor desligado, como se outra versão do jogo o tivesse escrito. */
  rewriteGame(json: string): void {
    const db = openDatabase(this.databaseFile);
    db.run('UPDATE Game SET state = ?', json);
    db.close();
  }

  /** Quanto cada um recebeu no início, segundo o histórico. Sem isto, a auditoria acusaria um saldo montado pelo teste. */
  rewriteStartingCash(startingCash: number): void {
    this.rewriteEvents((payload) => {
      const event = JSON.parse(payload) as GameEvent;
      return event.type === 'GAME_STARTED' ? JSON.stringify({ ...event, startingCash }) : payload;
    });
  }

  /** Reescreve o texto de cada evento gravado, com o servidor desligado. */
  rewriteEvents(change: (payload: string, seq: number) => string): void {
    const db = openDatabase(this.databaseFile);
    const rows = db.all('SELECT seq, payload FROM GameEvent') as { seq: number; payload: string }[];
    for (const { seq, payload } of rows) db.run('UPDATE GameEvent SET payload = ? WHERE seq = ?', change(payload, seq), seq);
    db.close();
  }

  /** Todos os eventos gravados, em ordem. Só para testes com uma partida. */
  savedEvents(): GameEvent[] {
    const db = openDatabase(this.databaseFile, true);
    const rows = db.all('SELECT seq, at, payload FROM GameEvent ORDER BY seq') as { seq: number; at: string; payload: string }[];
    db.close();
    return rows.map(({ seq, at, payload }) => {
      const { event, problem } = readStoredEvent(payload);
      if (!event) throw new Error(`evento ${seq}: ${problem}`);
      return { ...event, seq, at: new Date(at).getTime() };
    });
  }

  /** Refaz as contas pelos eventos gravados. Vazio = dinheiro e títulos conferem. */
  audit(): string[] {
    return auditDatabase(this.databaseFile);
  }

  /**
   * Refaz a partida só pelos passos gravados, com as regras, e compara com o estado e os eventos gravados. Vazio =
   * idêntica. Só para testes com uma partida, e que não a reescreveram.
   */
  replayProblems(): string[] {
    const db = openDatabase(this.databaseFile, true);
    const rows = db.all('SELECT gameId, payload FROM GameStep ORDER BY version') as { gameId: string; payload: string }[];
    db.close();
    const [start, ...steps] = rows.map(({ payload }) => JSON.parse(payload) as unknown);
    let { state, events } = startReplay(rows[0]!.gameId, replayStartSchema.parse(start));
    events = [...events];
    for (const step of steps) {
      const next = applyReplayStep(state, replayStepSchema.parse(step));
      state = next.state;
      events.push(...next.events);
    }
    const saved = this.savedGame();
    return [
      ...(isDeepStrictEqual(state, saved) ? [] : [`estado refeito na versão ${state.version}, gravado na ${saved.version}, e diferente`]),
      ...(isDeepStrictEqual(events, this.savedEvents()) ? [] : ['eventos diferentes']),
    ];
  }

  /** Apaga os primeiros passos, como se uma versão anterior do jogo tivesse começado a partida. */
  forgetSteps(count: number): void {
    const db = openDatabase(this.databaseFile);
    db.run('DELETE FROM GameStep WHERE version <= ?', count);
    db.close();
  }

  /** A sala existe no banco, com participantes: sobreviveria a um reinício. */
  roomIsSaved(code: string): boolean {
    const db = openDatabase(this.databaseFile, true);
    const row = db.get('SELECT COUNT(*) AS total FROM RoomPlayer p JOIN Room r ON r.id = p.roomId WHERE r.code = ?', code);
    db.close();
    return (row as { total: number }).total > 0;
  }

  /** Derruba o servidor e sobe outro, do zero, com o mesmo banco. */
  async restart(): Promise<void> {
    await this.close();
    await this.start();
  }

  async client(headers: Record<string, string> = {}, port = this.port): Promise<TestClient> {
    const client = new TestClient(port, headers, this.malformed);
    this.clients.push(client);
    await client.ready;
    return client;
  }

  async stop(): Promise<void> {
    for (const client of this.clients) client.socket.disconnect();
    await this.close();
    dropDatabase(this.databaseFile);
    rmSync(this.folder, { recursive: true, force: true });
    if (this.malformed.length > 0) throw new Error(`Avisos fora do formato: ${[...new Set(this.malformed)].slice(0, 3).join('\n')}`);
  }
}

type Emit = (name: string, ...args: unknown[]) => void;

export class TestClient {
  readonly socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  readonly ready: Promise<void>;
  room: RoomView | null = null;
  game: PublicGameState | null = null;
  events: GameEvent[] = [];
  highlights: Highlights = null;
  idleAt: number | null = null;
  notices: string[] = [];
  reactions: string[] = [];
  playerId = '';
  token = '';

  constructor(port: number, headers: Record<string, string>, malformed: string[] = []) {
    this.socket = io(`http://localhost:${port}`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: headers,
    });
    this.ready = new Promise((done, fail) => {
      this.socket.once('connect', done);
      this.socket.once('connect_error', fail);
    });
    this.socket.onAny((event: string, ...args: unknown[]) => {
      const problem = problemWith(event, args);
      if (problem) malformed.push(problem);
    });
    this.socket.on('room:update', (room) => {
      this.room = room;
    });
    this.socket.on('game:update', ({ state, events, highlights, idleAt }: GameUpdate) => {
      this.game = state;
      this.idleAt = idleAt;
      this.highlights = highlights;
      this.events.push(...events);
    });
    this.socket.on('player:presence', ({ kind }) => this.notices.push(kind));
    this.socket.on('player:reaction', ({ playerId, reaction }) => this.reactions.push(`${playerId}:${reaction}`));
    this.socket.on('session:replaced', () => this.notices.push('REPLACED'));
    this.socket.on('session:removed', ({ reason }) => this.notices.push(reason));
  }

  /** Envia e devolve a resposta crua, inclusive recusas. */
  send<T = unknown>(
    event: keyof ClientToServerEvents,
    payload?: unknown,
    apply?: (data: T) => void,
  ): Promise<Ack<T>> {
    const emit = this.socket.emit.bind(this.socket) as Emit;
    return new Promise((resolve) => {
      // Como no navegador: o estado da resposta é aplicado na hora em que ela chega.
      const done = (ack: Ack<T>): void => {
        if (ack.ok) apply?.(ack.data);
        resolve(ack);
      };
      if (payload === undefined) emit(event, done);
      else emit(event, payload, done);
    });
  }

  /** Envia esperando sucesso. */
  async ok<T = unknown>(
    event: keyof ClientToServerEvents,
    payload?: unknown,
    apply?: (data: T) => void,
  ): Promise<T> {
    const ack = await this.send<T>(event, payload, apply);
    if (!ack.ok) throw new Error(`${event}: ${ack.error.code} ${ack.error.message}`);
    return ack.data;
  }

  /** Envia esperando recusa; devolve o código. */
  async refused(event: keyof ClientToServerEvents, payload?: unknown): Promise<string> {
    const ack = await this.send(event, payload);
    return ack.ok ? 'ACEITO' : ack.error.code;
  }

  private adopt(session: Session, token: string): void {
    this.room = session.room;
    this.playerId = session.playerId;
    this.game = session.game?.state ?? null;
    this.highlights = session.game?.highlights ?? null;
    this.idleAt = session.game?.idleAt ?? null;
    this.token = token;
  }

  async create(name: string, options: object = {}): Promise<string> {
    const session = await this.ok<NewSession>('room:create', { name, ...options }, (data) => this.adopt(data, data.token));
    return session.room.code;
  }

  async join(code: string, name: string, password?: string): Promise<void> {
    await this.ok<NewSession>('room:join', { code, name, ...(password === undefined ? {} : { password }) }, (data) => this.adopt(data, data.token));
  }

  async resume(code: string, token: string): Promise<Session> {
    return this.ok<Session>('room:resume', { code, token }, (data) => this.adopt(data, token));
  }

  command(action: GameAction, requestId: string = randomUUID()): object {
    return {
      gameId: this.game!.id,
      requestId,
      action,
      ...(STEP_CHECKED_ACTIONS.has(action.type) ? { expectedStep: this.game!.step } : {}),
    };
  }

  async act(action: GameAction): Promise<void> {
    await this.ok('game:action', this.command(action));
  }

  get me(): PlayerState {
    return this.game!.players[this.playerId]!;
  }
}

export async function until(condition: () => boolean, what = 'condição', timeoutMs = 4_000): Promise<void> {
  const limit = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > limit) throw new Error(`Tempo esgotado esperando: ${what}`);
    await new Promise((done) => setTimeout(done, 5));
  }
}

/**
 * Deixa o laço de eventos dar `count` voltas. Cliente e servidor rodam no mesmo processo, então
 * isto acerta janelas de frações de milissegundo, que um setTimeout (até 15 ms no Windows) pula.
 */
export async function turns(count: number): Promise<void> {
  for (let i = 0; i < count; i++) await new Promise((done) => setImmediate(done));
}

export const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export interface Table {
  code: string;
  /** Na ordem de jogada sorteada. */
  seats: TestClient[];
}

/** Regras da sala: o padrão com o que o teste quiser mudar. */
export function settingsWith({
  maxPlayers = 6,
  timeLimitMinutes = null,
  goalPercent = null,
  botDelayMs = DEFAULT_SETTINGS.botDelayMs,
  botLevel = DEFAULT_SETTINGS.botLevel,
  allowsSpectators = false,
  ...rules
}: Partial<Omit<RoomSettings, 'rules'> & TableRules> = {}): RoomSettings {
  return { maxPlayers, timeLimitMinutes, goalPercent, botDelayMs, botLevel, allowsSpectators, rules: { ...DEFAULT_SETTINGS.rules, ...rules } };
}

/** Sala com a partida já iniciada. */
export async function startTable(server: TestServer, names: string[], settings?: object): Promise<Table> {
  const host = await server.client();
  const code = await host.create(names[0]!);
  const clients = [host];
  for (const name of names.slice(1)) {
    const client = await server.client();
    await client.join(code, name);
    clients.push(client);
  }
  if (settings) await host.ok('room:settings', settings);
  await host.ok('game:start');
  await until(() => clients.every((client) => client.game !== null), 'início da partida');
  return { code, seats: host.game!.order.map((id) => clients.find((client) => client.playerId === id)!) };
}

/** Espera todos enxergarem a mesma versão do estado. */
export async function inSync(...clients: TestClient[]): Promise<void> {
  await until(() => new Set(clients.map((client) => client.game?.version)).size === 1, 'todos na mesma versão');
}
