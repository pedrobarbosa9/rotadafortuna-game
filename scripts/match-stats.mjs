/**
 * Resume as partidas gravadas, para ajustar duração e economia com gente jogando, e não só com bots. Só lê, e pode
 * rodar com o jogo ligado. Mostra só contagens: nem apelidos, nem códigos de sala.
 *
 * As partidas são apagadas depois do prazo de guarda, então rode de vez em quando e anote o resultado.
 *
 * Uso: npm run db:stats -- [caminho/da/copia.db] [--json]
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { GROUPS, landsOfGroup } from '@rota/game-engine';
import { readStoredEvent } from '@rota/shared/events';
import Database from 'better-sqlite3';
import { hydrateGameState } from '../apps/server/src/database/gameState.ts';
import { DATABASE, fail } from './common.mjs';

/** Um intervalo maior que este entre duas jogadas é uma pausa, e não faz parte do ritmo da partida. */
const PAUSE_MS = 3 * 60_000;
const MINUTE_MS = 60_000;

const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean', default: false } } });
const file = positionals[0] ? resolve(positionals[0]) : DATABASE;
if (!existsSync(file)) fail(`Não há banco em ${file}.`);

const isOwnedByOne = ([first, ...others], owners) =>
  owners.get(first.id) !== undefined && others.every(({ id }) => owners.get(id) === owners.get(first.id));

/** Em que turno alguém completou o primeiro grupo, refeito pelos eventos. Null se ninguém conseguiu. */
function firstFullGroup(events) {
  const owners = new Map();
  let turn = 1;
  for (const event of events) {
    if (event.type === 'TURN_STARTED') turn = event.turn;
    else if (event.type === 'TITLES_DEALT') for (const id of event.propertyIds) owners.set(id, event.playerId);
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
  // Uma cópia de antes dos bots não tem a coluna.
  const knowsBots = db.pragma('table_info(RoomPlayer)').some(({ name }) => name === 'isBot');
  const bots = new Set(knowsBots ? db.prepare('SELECT id FROM RoomPlayer WHERE isBot').pluck().all() : []);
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
    const events = eventsOf.all(id).flatMap(({ payload, at }) => {
      const { event } = readStoredEvent(payload);
      return event ? [{ ...event, at: new Date(at).getTime() }] : [];
    });
    // O tempo escolhido no lobby não fica na partida terminada. Como ela acabou, sim.
    const ending = { TIME_UP: 'terminou pelo relógio', AGREEMENT: 'encerrada por acordo', GOAL: 'chegou à meta', LAST_STANDING: 'restou um' }[state.result.reason];
    // Um bot decide em segundos e negocia mal: misturado às pessoas, estragaria a duração e o equilíbrio medidos.
    // O bot tirado da sala antes de uma revanche some do banco: a partida de antes conta como só de pessoas.
    const hadBots = state.order.some((playerId) => bots.has(playerId)) || events.some(({ type, isOn }) => type === 'BOT_CONTROL' && isOn);
    const name = `${state.order.length} jogadores, partida ${state.ruleset.name.toLowerCase()}, ${ending}${hadBots ? ', com bots' : ''}`;
    tables.set(name, [...(tables.get(name) ?? []), describeMatch(state, events)]);
  }
  db.close();
} catch (error) {
  fail(`O banco não pôde ser lido: ${error.message}.`);
}

const summaries = [...tables].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([name, matches]) => {
  const typical = (key) => median(matches.map((match) => match[key]));
  const sum = (key) => matches.reduce((total, match) => total + Number(match[key]), 0);
  const groups = matches.flatMap(({ group }) => (group === null ? [] : [group]));
  const seats = Array.from({ length: Number(name[0]) }, (_, seat) => matches.filter(({ winnerSeat }) => winnerSeat === seat).length);
  return {
    name,
    matches: matches.length,
    minutes: typical('minutes'),
    turns: typical('turns'),
    secondsPerTurn: typical('secondsPerTurn'),
    /** Nulo se ninguém completou grupo em partida nenhuma. */
    firstFullGroupTurn: groups.length ? median(groups) : null,
    withoutFullGroup: matches.length - groups.length,
    freeTitles: typical('free'),
    trades: typical('trades'),
    auctions: typical('auctions'),
    bankruptcies: sum('bankrupt'),
    abandonments: sum('abandoned'),
    winsBySeat: seats,
  };
});

if (options.json) {
  console.log(JSON.stringify({ tables: summaries, unfinished, unreadable }, null, 2));
  process.exit();
}
if (summaries.length === 0) console.log('Nenhuma partida terminada no banco.');
for (const it of summaries) {
  console.log(
    [
      `${it.name}: ${it.matches} partida(s)`,
      `  Tempo jogado, sem as pausas: ${it.minutes} min (${it.turns} turnos de ${it.secondsPerTurn} s)`,
      `  Primeiro grupo completo: ${it.firstFullGroupTurn === null ? 'nunca' : `turno ${it.firstFullGroupTurn}`}${it.withoutFullGroup > 0 ? `, e em ${it.withoutFullGroup} ninguém completou` : ''}`,
      `  Títulos livres no fim: ${it.freeTitles}. Negócios: ${it.trades}. Leilões: ${it.auctions}`,
      `  Ao todo: ${it.bankruptcies} falência(s), ${it.abandonments} abandono(s)`,
      `  Vitórias por ordem de jogada: ${it.winsBySeat.join(' ')}`,
    ].join('\n'),
  );
}
if (summaries.length > 0) console.log('Os valores são medianas. Com poucas partidas, trate-os como pistas, e não como prova.');
if (unfinished > 0) console.log(`${unfinished} partida(s) sem fim ficaram de fora.`);
if (unreadable > 0) console.log(`${unreadable} partida(s) não abrem nesta versão: rode npm run db:check.`);
