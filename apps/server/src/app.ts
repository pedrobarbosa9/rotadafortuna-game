import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { Rng } from '@rota/game-engine';
import { BRAND } from '@rota/shared';
import express from 'express';
import { ROOT, type ServerConfig } from './config';
import { connectDatabase } from './database/client';
import { RoomRepository } from './database/roomRepository';
import { plainErrors, securityHeaders } from './middleware/security';
import { cryptoRng } from './services/identity';
import { createGateway } from './sockets/gateway';

const SWEEP_INTERVAL_MS = 10 * 60_000;
const IDLE_ROOM_MS = 30 * 60_000;

export interface RunningServer {
  port: number;
  http: HttpServer;
  close(): Promise<void>;
}

/** Interface compilada, servida pelo próprio servidor: um processo só para jogar. */
function serveWeb(app: express.Express): void {
  const dist = resolve(ROOT, 'apps/web/dist');
  const index = resolve(dist, 'index.html');
  if (!existsSync(index)) return;
  app.use('/assets', express.static(resolve(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(dist, { index: false }));
  app.get('/{*path}', (_request, response) => response.sendFile(index));
}

/** `rng` só é trocado por código, nos testes. Não existe configuração externa que altere os dados. */
export async function startServer(config: ServerConfig, rng: Rng = cryptoRng): Promise<RunningServer> {
  const db = connectDatabase(config.databaseFile);
  const repository = new RoomRepository(db);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, name: BRAND.name, version: BRAND.version });
  });
  serveWeb(app);
  app.use(plainErrors);

  const http = createServer(app);
  const gateway = createGateway(http, repository, config, rng);

  const sweep = async (): Promise<void> => {
    gateway.sweep();
    gateway.store.evictIdle(IDLE_ROOM_MS);
    await repository.deleteStaleRooms(config.roomRetentionDays);
  };
  await sweep();
  const sweepTimer = setInterval(() => {
    sweep().catch((error) => console.error('[limpeza]', error));
  }, SWEEP_INTERVAL_MS);

  await new Promise<void>((done, fail) => {
    http.once('error', fail);
    http.listen(config.port, done);
  });

  return {
    http,
    port: (http.address() as AddressInfo).port,
    async close() {
      clearInterval(sweepTimer);
      await gateway.close();
      await db.$disconnect();
    },
  };
}
