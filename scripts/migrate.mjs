/**
 * Aplica as migrações pendentes. Quieto quando não há nada a fazer; se falhar, diz o motivo e sai com erro, e o
 * jogo não chega a abrir a porta.
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { ROOT, fail, logLine } from './common.mjs';

const { status, stdout, stderr, error } = spawnSync(
  process.execPath,
  [resolve(ROOT, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
  { cwd: ROOT, encoding: 'utf8', env: { ...process.env, CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' } },
);

if (status !== 0) {
  fail(
    'O banco não pôde ser preparado, e o jogo não foi iniciado. Nada foi apagado. Tentar de novo sem resolver a causa dará no mesmo.',
    error?.message ?? `${stderr}\n${stdout}`.trim(),
  );
}
const applied = [...stdout.matchAll(/^\s*└─ (\S+)\//gm)].map(([, name]) => name);
if (applied.length > 0) console.log(logLine('info', `Banco atualizado: ${applied.join(', ')}.`));
