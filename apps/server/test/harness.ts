import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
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
  type RoomView,
  type ServerToClientEvents,
  type Session,
} from '@rota/shared';
import Database from 'better-sqlite3';
import { io, type Socket } from 'socket.io-client';
import { startServer, type RunningServer } from '../src/app';
import { ROOT, loadConfig, type ServerConfig } from '../src/config';
import { cryptoRng } from '../src/services/identity';
import { auditDatabase } from './audit';
import { UnreliableDatabase } from './unreliableRepository';

/** Faces de dado a usar nas próximas rolagens. Vazia, vale o sorteio de verdade. */
export class LoadedDice {
  private faces: number[] = [];

  next(...faces: number[]): void {
    this.faces.push(...faces);
  }

  readonly rng = {
    int: (maxExclusive: number): number => {
      const face = maxExclusive === 6 ? this.faces.shift() : undefined;
      return face === undefined ? cryptoRng.int(maxExclusive) : face - 1;
    },
  };
}

export function migrate(file: string): void {
  const db = new Database(file);
  const migrations = resolve(ROOT, 'prisma/migrations');
  for (const entry of readdirSync(migrations, { withFileTypes: true })) {
    if (entry.isDirectory()) db.exec(readFileSync(join(migrations, entry.name, 'migration.sql'), 'utf8'));
  }
  db.close();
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
  private readonly folder = mkdtempSync(join(tmpdir(), 'rota-'));
  private readonly clients: TestClient[] = [];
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
      { rng: this.dice.rng, wrapRepository: this.database.wrap },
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
    const db = new Database(this.databaseFile);
    // Regravar a linha deixaria a versão anterior dela no arquivo, coisa que o servidor não faz.
    db.pragma('secure_delete = ON');
    const since = new Date(Date.now() - hours * 3_600_000).toISOString();
    db.prepare('UPDATE Room SET updatedAt = ? WHERE code = ?').run(since, code);
    db.prepare('UPDATE Game SET updatedAt = ? WHERE roomId = (SELECT id FROM Room WHERE code = ?)').run(since, code);
    db.close();
  }

  /** Desliga sem apagar nada; `start` religa com o mesmo banco. */
  close(): Promise<void> {
    return this.server.close();
  }

  /** O texto gravado da partida. Só para testes com uma partida. */
  savedJson(): string {
    const db = new Database(this.databaseFile, { readonly: true });
    const row = db.prepare('SELECT state FROM Game').get() as { state: string };
    db.close();
    return row.state;
  }

  savedGame(): GameState {
    return JSON.parse(this.savedJson()) as GameState;
  }

  /** Troca o texto gravado, com o servidor desligado, como se outra versão do jogo o tivesse escrito. */
  rewriteGame(json: string): void {
    const db = new Database(this.databaseFile);
    db.prepare('UPDATE Game SET state = ?').run(json);
    db.close();
  }

  /** Quanto cada um recebeu no início, segundo o histórico. Sem isto, a auditoria acusaria um saldo montado pelo teste. */
  rewriteStartingCash(startingCash: number): void {
    const db = new Database(this.databaseFile);
    db.prepare("UPDATE GameEvent SET payload = json_set(payload, '$.startingCash', ?) WHERE type = 'GAME_STARTED'").run(startingCash);
    db.close();
  }

  /** Todos os eventos gravados, em ordem. Só para testes com uma partida. */
  savedEvents(): GameEvent[] {
    const db = new Database(this.databaseFile, { readonly: true });
    const rows = db.prepare('SELECT seq, at, payload FROM GameEvent ORDER BY seq').all() as { seq: number; at: string; payload: string }[];
    db.close();
    return rows.map(({ seq, at, payload }) => ({ ...JSON.parse(payload), seq, at: new Date(at).getTime() }) as GameEvent);
  }

  /** Refaz as contas pelos eventos gravados. Vazio = dinheiro e títulos conferem. */
  audit(): string[] {
    return auditDatabase(this.databaseFile);
  }

  /** A sala existe no banco, com participantes: sobreviveria a um reinício. */
  roomIsSaved(code: string): boolean {
    const db = new Database(this.databaseFile, { readonly: true });
    const row = db
      .prepare('SELECT COUNT(*) AS total FROM RoomPlayer p JOIN Room r ON r.id = p.roomId WHERE r.code = ?')
      .get(code);
    db.close();
    return (row as { total: number }).total > 0;
  }

  /** Derruba o servidor e sobe outro, do zero, com o mesmo banco. */
  async restart(): Promise<void> {
    await this.close();
    await this.start();
  }

  async client(headers: Record<string, string> = {}, port = this.port): Promise<TestClient> {
    const client = new TestClient(port, headers);
    this.clients.push(client);
    await client.ready;
    return client;
  }

  async stop(): Promise<void> {
    for (const client of this.clients) client.socket.disconnect();
    await this.close();
    rmSync(this.folder, { recursive: true, force: true });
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
  playerId = '';
  token = '';

  constructor(port: number, headers: Record<string, string>) {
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

  async create(name: string): Promise<string> {
    const session = await this.ok<NewSession>('room:create', { name }, (data) => this.adopt(data, data.token));
    return session.room.code;
  }

  async join(code: string, name: string): Promise<void> {
    await this.ok<NewSession>('room:join', { code, name }, (data) => this.adopt(data, data.token));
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
