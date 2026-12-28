import { resolve } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, expect, it } from 'vitest';

/** `npm run dev` atende a rede local, para abrir no celular. Só pode entregar o que a página usa. */

const WEB = resolve(import.meta.dirname, '..');
const ROOT = resolve(WEB, '../..').replaceAll('\\', '/');
let vite: ViteDevServer;
let address = '';

beforeAll(async () => {
  vite = await createServer({ root: WEB, configFile: resolve(WEB, 'vite.config.ts'), logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await vite.listen();
  address = vite.resolvedUrls!.local[0]!;
}, 60_000);
afterAll(() => vite.close());

const statusOf = async (file: string): Promise<number> => (await fetch(`${address}@fs/${ROOT}/${file}`)).status;

// Todos existem em qualquer cópia do projeto: para um arquivo que não existe, o Vite responde 200 com a página inicial. O
// banco, as cópias e o log caem na mesma regra, por estarem fora das pastas liberadas.
it('o que está fora das pastas da página não sai, com qualquer sufixo', async () => {
  for (const file of ['package.json', '.env.example', 'prisma/schema.prisma', 'apps/server/src/config.ts', 'packages/../package.json']) {
    for (const suffix of ['', '?raw', '?import&raw', '?url&inline']) expect([file + suffix, await statusOf(file + suffix)]).toEqual([file + suffix, 403]);
  }
});

it('a página continua recebendo o que precisa', async () => {
  for (const file of ['apps/web/src/main.tsx', 'packages/shared/src/brand.ts', 'packages/game-engine/src/index.ts']) expect([file, await statusOf(file)]).toEqual([file, 200]);
});
