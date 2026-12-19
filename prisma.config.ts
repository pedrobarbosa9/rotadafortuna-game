import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

const ROOT = import.meta.dirname;

try {
  process.loadEnvFile(resolve(ROOT, '.env'));
} catch {
  // Sem .env: valem os padrões abaixo.
}

const file = resolve(ROOT, (process.env.DATABASE_URL ?? 'file:./data/rota.db').replace(/^file:/, ''));
mkdirSync(dirname(file), { recursive: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: `file:${file.replaceAll('\\', '/')}` },
});
