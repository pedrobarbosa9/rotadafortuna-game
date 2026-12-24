import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from '../../src/config';
import { DATABASE_URL, GENERATED, TABLES } from './place';

const prisma = (...args: string[]): string =>
  execFileSync(process.execPath, [resolve(ROOT, 'node_modules/prisma/build/index.js'), ...args], { cwd: ROOT, encoding: 'utf8' });

/** Faz do esquema do jogo o mesmo esquema para PostgreSQL. Assim não há um segundo para esquecer de atualizar. */
export default function setup(): void {
  if (!/^postgres(ql)?:\/\//.test(DATABASE_URL)) {
    throw new Error('Diga em TEST_POSTGRES_URL qual PostgreSQL usar. Os testes criam e apagam esquemas nele.');
  }
  const schema = resolve(GENERATED, 'schema.prisma');
  const original = readFileSync(resolve(ROOT, 'prisma/schema.prisma'), 'utf8');
  const changed = original.replace('provider = "sqlite"', 'provider = "postgresql"').replace(/output\s*=\s*".*"/, 'output = "./client"');
  if (!changed.includes('"postgresql"') || !changed.includes('"./client"')) throw new Error('prisma/schema.prisma mudou de forma.');
  mkdirSync(GENERATED, { recursive: true });
  writeFileSync(schema, changed);
  prisma('generate', '--schema', schema);
  writeFileSync(TABLES, prisma('migrate', 'diff', '--from-empty', '--to-schema', schema, '--script'));
}
