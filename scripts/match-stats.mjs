/**
 * Resume as partidas gravadas, para ajustar duração e economia com gente jogando, e não só com bots. Só lê, e pode
 * rodar com o jogo ligado. Mostra só contagens: nem apelidos, nem códigos de sala.
 *
 * As partidas são apagadas depois do prazo de guarda, então rode de vez em quando e anote o resultado.
 *
 * Uso: npm run db:stats [-- caminho/da/copia.db]
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GROUPS, landsOfGroup } from '@rota/game-engine';
import Database from 'better-sqlite3';
import { hydrateGameState } from '../apps/server/src/database/gameState.ts';
import { DATABASE, fail } from './common.mjs';

/** Um intervalo maior que este entre duas jogadas é uma pausa, e não faz parte do ritmo da partida. */
const PAUSE_MS = 3 * 60_000;
const MINUTE_MS = 60_000;

const [argument] = process.argv.slice(2);
const file = argument ? resolve(argument) : DATABASE;
if (!existsSync(file)) fail(`Não há banco em ${file}.`);

const isOwnedByOne = ([first, ...others], owners) =>
  owners.get(first.id) !== undefined && others.every(({ id }) => owners.get(id) === owners.get(first.id));

/** Em que turno alguém completou o primeiro grupo, refeito pelos eventos. Null se ninguém conseguiu. */
function firstFullGroup(events) {
  const owners = new Map();
  let turn = 1;
  for (const event of events) {
    if (event.type === 'TURN_STARTED') turn = event.turn;
    else if (event.type === 'PROPERTY_BOUGHT' || event.type === 'AUCTION_WON') owners.set(event.propertyId, event.playerId);
    else if (event.type === 'TRADE_ACCEPTED') {
      const { fromId, toId, offer, request } = event.trade;
      for (const id of offer.propertyIds) owners.set(id, toId);
      for (const id of request.propertyIds) owners.set(id, fromId);
    } else if (event.type === 'PLAYER_ELIMINATED') {
      for (const id of event.propertyIds) owners.set(id, event.creditorId === 'BANK' ? undefined : event.creditorId);
    } else continue;
    if (GROUPS.some(({ id }) => isOwnedByOne(landsOfGroup(id), owners))) return turn;
  }
  return null;
}

function describeMatch(state, events) {
  const count = (type) => events.filter((event) => event.type === type).length;
  const eliminated = (status) => events.filter((event) => event.type === 'PLAYER_ELIMINATED' && event.status === status).length;
  const playedMs = events.reduce((total, { at }, i) => (i === 0 ? 0 : total + Math.min(PAUSE_MS, at - events[i - 1].at)), 0);
  return {
    minutes: playedMs / MINUTE_MS,
    turns: state.turn,
    secondsPerTurn: playedMs / 1000 / state.turn,
    group: firstFullGroup(events),
    free: Object.values(state.properties).filter(({ ownerId }) => ownerId === null).length,
    trades: count('TRADE_ACCEPTED'),
    auctions: count('AUCTION_STARTED'),
    bankrupt: eliminated('BANKRUPT'),
    abandoned: eliminated('ABANDONED'),
    winnerSeat: state.order.indexOf(state.result.winnerId),
  };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2);
};

const tables = new Map();
let unfinished = 0;
let unreadable = 0;
try {
  const db = new Database(file, { readonly: true });
  const eventsOf = db.prepare('SELECT payload, at FROM GameEvent WHERE gameId = ? ORDER BY seq');
  for (const { id, phase, state: json } of db.prepare('SELECT id, phase, state FROM Game ORDER BY startedAt').all()) {
    if (phase !== 'GAME_OVER') {
      unfinished += 1;
      continue;
    }
    let state;
    try {
      state = hydrateGameState(json);
    } catch {
      unreadable += 1;
      continue;
    }
    const events = eventsOf.all(id).map(({ payload, at }) => ({ ...JSON.parse(payload), at: new Date(at).getTime() }));
    // O tempo escolhido no lobby não fica na partida terminada. Como ela acabou, sim.
    const ending = state.result.reason === 'TIME_UP' ? 'terminou pelo relógio' : 'restou um';
    const name = `${state.order.length} jogadores, modo ${state.ruleset.name.toLowerCase()}, ${ending}`;
    tables.set(name, [...(tables.get(name) ?? []), describeMatch(state, events)]);
  }
  db.close();
} catch (error) {
  fail(`O banco não pôde ser lido: ${error.message}.`);
}

if (tables.size === 0) console.log('Nenhuma partida terminada no banco.');
for (const [name, matches] of [...tables].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))) {
  const typical = (key) => median(matches.map((match) => match[key]));
  const sum = (key) => matches.reduce((total, match) => total + Number(match[key]), 0);
  const groups = matches.flatMap(({ group }) => (group === null ? [] : [group]));
  const seats = Array.from({ length: Number(name[0]) }, (_, seat) => matches.filter(({ winnerSeat }) => winnerSeat === seat).length);
  console.log(
    [
      `${name}: ${matches.length} partida(s)`,
      `  Tempo jogado, sem as pausas: ${typical('minutes')} min (${typical('turns')} turnos de ${typical('secondsPerTurn')} s)`,
      `  Primeiro grupo completo: ${groups.length ? `turno ${median(groups)}` : 'nunca'}${groups.length < matches.length ? `, e em ${matches.length - groups.length} ninguém completou` : ''}`,
      `  Títulos livres no fim: ${typical('free')}. Negócios: ${typical('trades')}. Leilões: ${typical('auctions')}`,
      `  Ao todo: ${sum('bankrupt')} falência(s), ${sum('abandoned')} abandono(s)`,
      `  Vitórias por ordem de jogada: ${seats.join(' ')}`,
    ].join('\n'),
  );
}
if (tables.size > 0) console.log('Os valores são medianas. Com poucas partidas, trate-os como pistas, e não como prova.');
if (unfinished > 0) console.log(`${unfinished} partida(s) sem fim ficaram de fora.`);
if (unreadable > 0) console.log(`${unreadable} partida(s) não abrem nesta versão: rode npm run db:check.`);
