/**
 * Diz se tudo o que está gravado abre nesta versão do jogo: o estado de cada partida, os eventos dela e as regras de
 * cada sala. Serve para antes de atualizar: rode com o código novo, sobre o banco ou uma cópia dele. Só lê, e pode
 * rodar com o jogo ligado.
 *
 * Uso: npm run db:check [-- caminho/da/copia.db]
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { readStoredEvent } from '@rota/shared/events';
import { hydrateGameState, hydrateSettings } from '../apps/server/src/database/gameState.ts';
import { DATABASE, fail } from './common.mjs';

const [argument] = process.argv.slice(2);
const file = argument ? resolve(argument) : DATABASE;
if (!existsSync(file)) fail(`Não há banco em ${file}.`);

/** Um evento estragado costuma ter vizinhos iguais: a contagem diz mais que a lista inteira. */
const EVENTS_SHOWN = 3;

let total = 0;
/** Partida que não abre: o servidor responderia GAME_UNREADABLE. */
const problems = [];
/** O que o servidor contorna, mas não deveria acontecer. */
const losses = [];
try {
  const db = new Database(file, { readonly: true });
  // Uma de cada vez: todas juntas na memória pesariam em um banco grande.
  const eventsOf = db.prepare('SELECT seq, payload FROM GameEvent WHERE gameId = ? ORDER BY seq');
  const games = db.prepare('SELECT g.id, g.state, g.phase, r.code FROM Game g JOIN Room r ON r.id = g.roomId ORDER BY g.startedAt');
  for (const { id, state, phase, code } of games.iterate()) {
    total += 1;
    try {
      // A mesma porta por onde o servidor abre uma partida: converte, completa e confere as regras.
      hydrateGameState(state);
    } catch (error) {
      problems.push(`sala ${code}, partida ${id}${phase === 'GAME_OVER' ? ' (já terminada)' : ''}: ${error.message}`);
    }
    const unread = [];
    for (const { seq, payload } of eventsOf.iterate(id)) {
      const { problem } = readStoredEvent(payload);
      if (problem) unread.push(`${seq} (${problem})`);
    }
    if (unread.length > 0) {
      const more = unread.length > EVENTS_SHOWN ? ` e mais ${unread.length - EVENTS_SHOWN}` : '';
      losses.push(`sala ${code}, partida ${id}: ${unread.length} evento(s) fora do histórico: ${unread.slice(0, EVENTS_SHOWN).join('; ')}${more}`);
    }
  }
  for (const { code, settings, currentGameId, games: owned } of db
    .prepare('SELECT code, settings, currentGameId, (SELECT COUNT(*) FROM Game g WHERE g.id = r.currentGameId) AS games FROM Room r')
    .iterate()) {
    try {
      hydrateSettings(settings);
    } catch (error) {
      problems.push(`sala ${code}: as regras gravadas não podem ser lidas: ${error.message}`);
    }
    if (currentGameId && owned === 0) problems.push(`sala ${code}: aponta para uma partida que não existe`);
  }
  db.close();
} catch (error) {
  fail(`O banco não pôde ser lido: ${error.message}.`);
}

if (problems.length + losses.length > 0) {
  if (problems.length > 0) console.error(`${problems.length} de ${total} partida(s) não abrem nesta versão:`);
  for (const problem of problems) console.error(`- ${problem}`);
  if (losses.length > 0) console.error('Partidas que abrem, mas perdem parte do histórico:');
  for (const loss of losses) console.error(`- ${loss}`);
  console.error('Não atualize antes de resolver. Nada foi alterado.');
  process.exit(1);
}
if (total === 0) console.log('Não há partidas gravadas.');
else console.log(total === 1 ? 'A única partida gravada abre nesta versão.' : `As ${total} partidas gravadas abrem nesta versão.`);
