/**
 * Ensaio de restauração: prova que a cópia mais recente volta mesmo a ser um banco jogável. Restaura em uma pasta
 * temporária com o próprio `db:restore`, aplica as migrações como o `npm start` faria e roda o `db:check`. Não toca no
 * banco nem nas cópias, e pode rodar com o jogo ligado.
 *
 * Uso: npm run db:restore-drill [-- pasta/das/copias]
 *
 * Sai com erro se não houver cópia, se ela não restaurar ou se alguma partida não abrir. Uma vez por semana basta.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DATABASE, ROOT, fail } from './common.mjs';
import { newestBackup } from './backupFiles.mjs';

const HOUR_MS = 3_600_000;
/** O backup é diário. Mais que isto sem cópia nova quer dizer que ele parou. */
const STALE_HOURS = 48;

const [argument] = process.argv.slice(2);
const folder = argument ? resolve(argument) : resolve(dirname(DATABASE), 'backups');
const newest = newestBackup(folder);
if (!newest) fail(`Não há cópia nenhuma em ${folder}. Faça uma com npm run db:backup.`);

const scratch = mkdtempSync(join(tmpdir(), 'rota-ensaio-'));
const steps = [
  ['restaurar', ['scripts/restore.mjs', newest.file]],
  ['aplicar as migrações', ['scripts/migrate.mjs']],
  ['conferir as partidas', ['--import', 'tsx', 'scripts/check-games.mjs']],
];
let failure = null;
let checked = '';
try {
  for (const [what, args] of steps) {
    const { status, stdout, stderr, error } = spawnSync(process.execPath, args, {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: `file:${join(scratch, 'rota.db')}`, LOG_FORMAT: 'text' },
    });
    checked = stdout.trim();
    if (status === 0) continue;
    failure = `não consegui ${what}. ${error?.message ?? `${stderr}\n${stdout}`.trim()}`;
    break;
  }
} finally {
  // Tem apelidos, como o banco: não pode ficar esquecida na pasta temporária.
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

const hours = Math.round((Date.now() - newest.at) / HOUR_MS);
if (failure) fail(`O ensaio falhou com ${basename(newest.file)}: ${failure}`);
console.log(`${basename(newest.file)}, de ${hours} hora(s) atrás, restaura bem. ${checked}`);
if (hours > STALE_HOURS) fail(`Mas ela é antiga: o backup diário pode ter parado. Veja data/backups/backup.log.`);
