import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { BRAND } from '@rota/shared';
import { startServer } from './app';
import { ROOT, loadConfig } from './config';
import { logError, logInfo, setLogFormat } from './services/log';

try {
  process.loadEnvFile(resolve(ROOT, '.env'));
} catch {
  // O .env é opcional: todos os valores têm padrão.
}

/** Hospedagens costumam matar o processo de 10 a 30 segundos depois de pedir que ele saia. */
const SHUTDOWN_LIMIT_MS = 9_000;

const config = loadConfig(process.env);
setLogFormat(config.logFormat);
const server = await startServer(config).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  logError('servidor', `A porta ${config.port} já está em uso. Feche o outro programa ou defina PORT no arquivo .env.`);
  process.exit(1);
});
logInfo(`${BRAND.name} ${BRAND.version} no ar em http://localhost:${server.port}`);
// Em desenvolvimento a página vem do Vite, que mostra o próprio endereço de rede.
const servesPage = import.meta.filename.endsWith('.js');
if (servesPage && !config.host) {
  for (const { address, family, internal } of Object.values(networkInterfaces()).flatMap((list) => list ?? [])) {
    if (family === 'IPv4' && !internal) logInfo(`Outros aparelhos da mesma rede: http://${address}:${server.port}`);
  }
}

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    logInfo('Desligando: terminando de gravar as jogadas em andamento.');
    const limit = setTimeout(() => {
      logError('servidor', 'O desligamento passou do tempo e foi forçado.');
      process.exit(1);
    }, SHUTDOWN_LIMIT_MS);
    server
      .close()
      .then(() => 0)
      .catch((error: unknown) => {
        logError('servidor', error);
        return 1;
      })
      .then((code) => {
        clearTimeout(limit);
        process.exit(code);
      });
  });
}
