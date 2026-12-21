/**
 * Volta o banco para uma cópia feita por `npm run db:backup`. O jogo precisa estar desligado.
 *
 * Uso: npm run db:restore -- data/backups/rota-AAAA-MM-DD_HH-MM-SS.db
 *
 * O banco atual não é apagado: vai para data/backups, de onde pode voltar pelo mesmo comando. O que foi jogado
 * depois da cópia deixa de valer.
 */
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { DATABASE, ROOT, fail, stamp } from './common.mjs';

/** Restos de um banco em modo WAL. Ao lado da cópia, seriam aplicados sobre ela ou a tornariam ilegível. */
const LEFTOVERS = ['-wal', '-shm', '-journal'];
const show = (file) => relative(ROOT, file);

const [argument] = process.argv.slice(2);
if (!argument) fail('Diga qual cópia restaurar. Exemplo: npm run db:restore -- data/backups/rota-2026-12-21_04-00-00.db');
const source = resolve(argument);
if (!existsSync(source)) fail(`Não encontrei ${source}.`);
if (source === DATABASE) fail('Esse é o banco em uso, e não uma cópia.');

// Trabalha em uma cópia da cópia: abrir o original já poderia criar arquivos ao lado dele.
const incoming = `${DATABASE}.restaurando`;
mkdirSync(dirname(DATABASE), { recursive: true });
rmSync(incoming, { force: true });
copyFileSync(source, incoming);
let rooms;
const copy = new Database(incoming);
try {
  // Uma cópia antiga pode estar em modo WAL. Assim ela volta a ser um arquivo só antes de trocar de nome.
  copy.pragma('journal_mode = DELETE');
  const health = copy.pragma('integrity_check', { simple: true });
  if (health !== 'ok') throw new Error(health);
  rooms = copy.prepare('SELECT COUNT(*) AS total FROM Room').get().total;
  copy.close();
} catch (error) {
  // O Windows não apaga arquivo aberto.
  copy.close();
  rmSync(incoming, { force: true });
  fail(`Essa cópia não pode ser usada: ${error.message}. Nada foi alterado.`);
}

let kept = null;
if (existsSync(DATABASE)) {
  kept = resolve(dirname(DATABASE), 'backups', `rota-antes-da-restauracao-${stamp()}.db`);
  mkdirSync(dirname(kept), { recursive: true });
  // Abrir um banco danificado pode apagar o "-wal" dele, que tem as últimas jogadas. Guarda antes de tentar.
  if (existsSync(`${DATABASE}-wal`)) copyFileSync(`${DATABASE}-wal`, `${kept}-wal`);
  try {
    const current = new Database(DATABASE, { timeout: 1_000 });
    try {
      // Só dá certo se ninguém mais estiver com o banco aberto. E junta as últimas jogadas no arquivo principal.
      current.pragma('journal_mode = DELETE');
    } finally {
      current.close();
    }
    rmSync(`${kept}-wal`, { force: true });
  } catch (error) {
    if (error.code === 'SQLITE_BUSY' || error.code === 'SQLITE_LOCKED') {
      rmSync(incoming, { force: true });
      rmSync(`${kept}-wal`, { force: true });
      fail('O jogo está ligado. Pare-o com Ctrl+C e repita. Nada foi alterado.');
    }
    // Banco danificado: costuma ser o motivo da restauração. Vai para o lado como está, com o "-wal" guardado.
  }
  try {
    renameSync(DATABASE, kept);
  } catch (error) {
    rmSync(incoming, { force: true });
    rmSync(`${kept}-wal`, { force: true });
    fail(`Outro programa está usando o banco (${error.code}). Feche-o e repita. Nada foi alterado.`);
  }
}
for (const suffix of LEFTOVERS) rmSync(`${DATABASE}${suffix}`, { force: true });
renameSync(incoming, DATABASE);

console.log(`Banco restaurado de ${show(source)}, com ${rooms} sala(s).`);
if (kept) console.log(`O anterior ficou em ${show(kept)}.`);
console.log('Inicie o jogo com npm start. As partidas voltam ao ponto da cópia.');
