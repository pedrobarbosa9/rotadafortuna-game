import { resolve } from 'node:path';
import { BRAND } from '@rota/shared';
import { startServer } from './app';
import { ROOT, loadConfig } from './config';

try {
  process.loadEnvFile(resolve(ROOT, '.env'));
} catch {
  // O .env é opcional: todos os valores têm padrão.
}

const config = loadConfig(process.env);
const server = await startServer(config).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`A porta ${config.port} já está em uso. Feche o outro programa ou defina PORT no arquivo .env.`);
  process.exit(1);
});
console.log(`${BRAND.name} ${BRAND.version} no ar em http://localhost:${server.port}`);

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    server.close().finally(() => process.exit(0));
  });
}
