/**
 * Diz se todas as partidas gravadas abrem nesta versão do jogo. Serve para antes de atualizar: rode com o código novo,
 * sobre o banco ou uma cópia dele. Só lê, e pode rodar com o jogo ligado.
 *
 * Uso: npm run db:check [-- caminho/da/copia.db]
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { hydrateGameState } from '../apps/server/src/database/gameState.ts';
import { DATABASE, fail } from './common.mjs';

const [argument] = process.argv.slice(2);
const file = argument ? resolve(argument) : DATABASE;
if (!existsSync(file)) fail(`Não há banco em ${file}.`);

let total = 0;
const problems = [];
try {
  const db = new Database(file, { readonly: true });
  // Uma de cada vez: todas juntas na memória pesariam em um banco grande.
  const games = db.prepare('SELECT g.id, g.state, g.phase, r.code FROM Game g JOIN Room r ON r.id = g.roomId ORDER BY g.startedAt');
  for (const { id, state, phase, code } of games.iterate()) {
    total += 1;
    try {
      // A mesma porta por onde o servidor abre uma partida: converte, completa e confere as regras.
      hydrateGameState(state);
    } catch (error) {
      problems.push(`sala ${code}, partida ${id}${phase === 'GAME_OVER' ? ' (já terminada)' : ''}: ${error.message}`);
    }
  }
  db.close();
} catch (error) {
  fail(`O banco não pôde ser lido: ${error.message}.`);
}

if (problems.length > 0) {
  console.error(`${problems.length} de ${total} partida(s) não abrem nesta versão:`);
  for (const problem of problems) console.error(`- ${problem}`);
  console.error('Não atualize antes de resolver. Nada foi alterado.');
  process.exit(1);
}
if (total === 0) console.log('Não há partidas gravadas.');
else console.log(total === 1 ? 'A única partida gravada abre nesta versão.' : `As ${total} partidas gravadas abrem nesta versão.`);
