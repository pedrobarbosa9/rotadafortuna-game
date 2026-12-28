import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { resolve } from 'node:path';
import type { Rng } from '@rota/game-engine';
import express from 'express';
import { ROOT, type ServerConfig } from './config';
import { connectDatabase } from './database/client';
import { RoomRepository } from './database/roomRepository';
import { clientErrors } from './middleware/clientError';
import { healthCheck } from './middleware/health';
import { metricsRoute } from './middleware/metrics';
import { surviveBrokenUpgrades } from './middleware/upgrade';
import { plainErrors, robots, securityContact, securityHeaders, unknownAddress } from './middleware/security';
import { precompressed } from './middleware/precompressed';
import { cryptoRng } from './services/identity';
import { logError } from './services/log';
import { Metrics } from './services/metrics';
import { webPushSender, type PushSender } from './services/push';
import { createGateway } from './sockets/gateway';

const SWEEP_INTERVAL_MS = 10 * 60_000;
const IDLE_ROOM_MS = 30 * 60_000;
const DAY_MS = 24 * 3_600_000;
/** Lobby em que nada começou não tem o que guardar: some bem antes das partidas. */
const LOBBY_RETENTION_MS = DAY_MS;

export interface RunningServer {
  port: number;
  http: HttpServer;
  /** Quantos lugares, em todas as salas na memória, constam como conectados. */
  connectedMembers(): number;
  /** Conexões abertas, inclusive as que ainda não entraram em sala nenhuma. */
  openConnections(): number;
  /** A limpeza que roda sozinha de tempos em tempos. */
  sweep(): Promise<void>;
  /** Para de aceitar conexões, termina de gravar o que já chegou e solta o banco. Pode ser chamado mais de uma vez. */
  close(): Promise<void>;
}

/** Interface compilada, servida pelo próprio servidor: um processo só para jogar. */
function serveWeb(app: express.Express): void {
  const dist = resolve(ROOT, 'apps/web/dist');
  const index = resolve(dist, 'index.html');
  if (!existsSync(index)) return;
  const assets = resolve(dist, 'assets');
  app.use('/assets', precompressed(assets), express.static(assets, { immutable: true, maxAge: '1y', fallthrough: false }));
  // Uma versão nova precisa ser vista logo, e o Cloudflare guardaria um .js por horas se nada fosse dito.
  app.get('/sw.js', (_request, response) => response.sendFile(resolve(dist, 'sw.js'), { headers: { 'Cache-Control': 'no-cache' }, cacheControl: false }));
  app.use(express.static(dist, { index: false }));
  app.get('/{*path}', (_request, response) => response.sendFile(index));
}

/**
 * Pontos que só os testes trocam, e só por código. Não existe configuração externa que altere
 * os dados sorteados ou a gravação.
 */
export interface ServerOverrides {
  rng?: Rng;
  wrapRepository?: (repository: RoomRepository) => RoomRepository;
  /** Multiplica as esperas dos bots: uma partida inteira deles, no ritmo de gente, levaria horas. */
  botPace?: number;
  /** No lugar de quem fala com os serviços de push dos navegadores. */
  pushSender?: PushSender;
}

export async function startServer(config: ServerConfig, overrides: ServerOverrides = {}): Promise<RunningServer> {
  const { rng = cryptoRng, wrapRepository = (repository) => repository, botPace = 1 } = overrides;
  const pushSender = overrides.pushSender ?? (config.pushKeys && webPushSender(config.pushKeys));
  const db = await connectDatabase(config.databaseFile);
  const repository = wrapRepository(new RoomRepository(db));
  const metrics = new Metrics();

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.get('/api/health', healthCheck(() => repository.ping()));
  const crashes = clientErrors(config, metrics);
  app.post('/api/client-error', ...crashes.handlers);
  app.get('/metrics', metricsRoute(metrics, config.metricsToken));
  app.get('/robots.txt', robots);
  app.get('/.well-known/security.txt', securityContact(config.securityContact));
  serveWeb(app);
  app.use(unknownAddress);
  app.use(plainErrors);

  const http = createServer(app);
  surviveBrokenUpgrades(http);
  // O `closeAllConnections()` do Node não alcança as que viraram WebSocket.
  const connections = new Set<Socket>();
  http.on('connection', (connection: Socket) => {
    connections.add(connection);
    connection.once('close', () => connections.delete(connection));
  });
  const gateway = createGateway(http, repository, config, rng, metrics, pushSender, botPace);

  const sweep = async (): Promise<void> => {
    gateway.sweep();
    crashes.sweep();
    gateway.store.evictIdle(IDLE_ROOM_MS);
    await gateway.store.expireLobbies(LOBBY_RETENTION_MS);
    await gateway.store.expireRooms(config.roomRetentionDays * DAY_MS);
    await repository.eraseTraces();
  };
  await sweep();
  let sweeping = Promise.resolve();
  const sweepTimer = setInterval(() => {
    sweeping = sweep().catch((error: unknown) => logError('limpeza', error));
  }, SWEEP_INTERVAL_MS);

  await new Promise<void>((done, fail) => {
    http.once('error', fail);
    http.listen({ port: config.port, ...(config.host ? { host: config.host } : {}) }, done);
  });

  let closing: Promise<void> | null = null;
  const shutDown = async (): Promise<void> => {
    clearInterval(sweepTimer);
    // Primeiro a porta: ninguém novo entra enquanto as jogadas que já chegaram são gravadas.
    const portClosed = new Promise<void>((done) => http.close(() => done()));
    await gateway.close();
    // Só restam páginas e figuras sendo baixadas e aparelhos que não respondem; nada disso se perde.
    for (const connection of connections) connection.destroy();
    await portClosed;
    await sweeping;
    await db.$disconnect();
  };

  return {
    http,
    connectedMembers: () => gateway.store.connectedMembers(),
    openConnections: () => gateway.io.engine.clientsCount,
    sweep,
    port: (http.address() as AddressInfo).port,
    close: () => (closing ??= shutDown()),
  };
}
