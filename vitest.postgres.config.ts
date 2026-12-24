import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Os testes que mais dependem do banco, contra um PostgreSQL de verdade. O jogo continua em SQLite: aqui só se
 * confere que nada no servidor conta com ele. Uso: TEST_POSTGRES_URL=postgresql://... npm run test:postgres
 */
const at = (path: string): string => resolve(import.meta.dirname, 'apps/server', path);
const REPLACED = new Map([
  [at('src/database/client.ts'), at('test/postgres/client.ts')],
  [at('test/testDatabase.ts'), at('test/postgres/testDatabase.ts')],
]);

export default defineConfig({
  plugins: [
    {
      name: 'postgres-no-lugar-do-sqlite',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        const found = await this.resolve(source, importer, { ...options, skipSelf: true });
        return found ? REPLACED.get(resolve(found.id)) : null;
      },
    },
  ],
  test: {
    include: ['recovery', 'races', 'database', 'legacy'].map((name) => `apps/server/test/${name}.test.ts`),
    globalSetup: 'apps/server/test/postgres/setup.ts',
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
