/**
 * Copia o banco com o servidor ligado. Usa o backup do próprio SQLite: copiar o arquivo pelo sistema
 * operacional durante uma gravação pode gerar uma cópia inválida.
 *
 * Uso: npm run db:backup [-- caminho/da/copia.db]
 */
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import Database from 'better-sqlite3';

const ROOT = resolve(import.meta.dirname, '..');

try {
  process.loadEnvFile(resolve(ROOT, '.env'));
} catch {
  // O .env é opcional: vale o mesmo padrão do servidor.
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const source = resolve(ROOT, (process.env.DATABASE_URL ?? 'file:./data/rota.db').replace(/^file:/, ''));
// Hora local, com "-" no lugar de ":", que o Windows não aceita em nome de arquivo.
const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replaceAll(':', '-');
const target = process.argv[2] ? resolve(process.argv[2]) : resolve(dirname(source), 'backups', `rota-${stamp}.db`);

if (!existsSync(source)) fail(`Não há banco em ${source}. Confira DATABASE_URL no arquivo .env.`);
if (existsSync(target)) fail(`Já existe um arquivo em ${target}. Escolha outro nome: nada foi substituído.`);
mkdirSync(dirname(target), { recursive: true });

// Só ganha o nome final depois de conferida: uma cópia interrompida nunca parece completa.
const partial = `${target}.parcial`;
rmSync(partial, { force: true });
try {
  const db = new Database(source, { readonly: true, fileMustExist: true });
  await db.backup(partial);
  db.close();

  // O jogo usa o modo WAL, que espalha o banco por três arquivos. A cópia volta a ser um arquivo só.
  const copy = new Database(partial);
  copy.pragma('journal_mode = DELETE');
  const result = copy.pragma('integrity_check', { simple: true });
  copy.close();
  if (result !== 'ok') throw new Error(`a conferência da cópia acusou: ${result}`);
  renameSync(partial, target);
} catch (error) {
  rmSync(partial, { force: true });
  fail(`O backup falhou: ${error.message}. O banco original não foi alterado.`);
}

const shown = relative(process.cwd(), target);
console.log(`Backup conferido em ${shown.startsWith('..') ? target : shown} (${Math.ceil(statSync(target).size / 1024)} KB).`);
