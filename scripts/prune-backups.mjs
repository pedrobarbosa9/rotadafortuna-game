/**
 * Apaga as cópias de segurança com mais de N dias. A página promete que tudo some em 30, e o prazo das cópias se soma
 * ao do banco (ROOM_RETENTION_DAYS): os dois juntos não podem passar de 30.
 *
 * Uso: npm run db:prune -- --days 7 [--dry-run] [--yes] [--daily] [--dir pasta]
 *
 *   --dry-run  só mostra o que sairia
 *   --yes      apaga sem perguntar; sem ele e sem um terminal para perguntar, nada é apagado
 *   --daily    para quem roda uma vez por dia: apaga já o que passaria do prazo antes da próxima vez
 *   --dir      outra pasta de cópias, no lugar de "backups" ao lado do banco
 *
 * Só mexe em arquivos com o nome que o próprio jogo dá às cópias. Um arquivo seu na mesma pasta fica onde está.
 */
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { DATABASE, fail } from './common.mjs';
import { BACKUP_NAME } from './backupFiles.mjs';

const DAY_MS = 86_400_000;
/** Um dia até a próxima vez, e meia hora de atraso possível no agendamento. */
const DAILY_MARGIN_MS = DAY_MS + 30 * 60_000;

let options;
try {
  options = parseArgs({
    options: {
      days: { type: 'string' },
      dir: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
      daily: { type: 'boolean', default: false },
    },
  }).values;
} catch (error) {
  fail(`${error.message} Exemplo: npm run db:prune -- --days 7 --dry-run`);
}

const days = Number(options.days);
if (!options.days || !Number.isInteger(days) || days < 1) fail('Diga quantos dias guardar. Exemplo: npm run db:prune -- --days 7 --dry-run');
if (options.daily && days < 2) fail('Com --daily o prazo mínimo é de 2 dias: com 1, a cópia recém-feita já sairia.');

const folder = options.dir ? resolve(options.dir) : resolve(dirname(DATABASE), 'backups');
if (!existsSync(folder)) {
  console.log(`Não há cópias: a pasta ${folder} não existe.`);
  process.exit(0);
}

const limit = Date.now() - days * DAY_MS + (options.daily ? DAILY_MARGIN_MS : 0);
const copies = readdirSync(folder, { withFileTypes: true })
  .filter((entry) => entry.isFile() && BACKUP_NAME.test(entry.name))
  .map(({ name }) => ({ name, file: resolve(folder, name), at: statSync(resolve(folder, name)).mtimeMs }))
  .sort((a, b) => a.at - b.at);
const old = copies.filter(({ at }) => at < limit);
const kept = copies.length - old.length;

if (old.length === 0) {
  console.log(`Cópias antigas apagadas: 0. Guardadas: ${kept}.`);
  process.exit(0);
}
if (options['dry-run'] || !options.yes) {
  console.log(`Com mais de ${days} dias${options.daily ? ' até a próxima limpeza' : ''}, em ${folder}:`);
  for (const { name, at } of old) console.log(`- ${name} (${new Date(at).toLocaleString('pt-BR')})`);
  if (kept === 0) console.log('Atenção: não sobraria nenhuma cópia.');
}
if (options['dry-run']) {
  console.log(`Seriam apagadas: ${old.length}. Guardadas: ${kept}. Nada foi alterado.`);
  process.exit(0);
}
if (!options.yes) {
  if (!process.stdin.isTTY) fail('Repita com --yes para apagar. Nada foi alterado.');
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question('Apagar de vez? Digite "sim": ');
  terminal.close();
  if (answer.trim().toLowerCase() !== 'sim') fail('Nada foi alterado.');
}

let removed = 0;
const stuck = [];
for (const { name, file } of old) {
  try {
    rmSync(file);
    removed += 1;
  } catch (error) {
    stuck.push(`${name} (${error.code})`);
  }
}
console.log(`Cópias antigas apagadas: ${removed}. Guardadas: ${kept}.`);
if (stuck.length > 0) fail(`Não pude apagar: ${stuck.join(', ')}. Algum programa está com elas abertas?`);
