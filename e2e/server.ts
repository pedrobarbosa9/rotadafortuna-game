/**
 * Servidor usado só nos testes de navegador. É o servidor de verdade, com banco descartável e
 * dados de jogo que o teste pode escolher por uma segunda porta, aberta apenas na própria máquina.
 */
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { findInvariantViolations, hotelsOf, housesOf } from '@rota/game-engine';
import type { GameState } from '@rota/shared';
import Database from 'better-sqlite3';
import { generateVAPIDKeys } from 'web-push';
import { startServer } from '../apps/server/src/app';
import type { PushSender } from '../apps/server/src/services/push';
import { auditDatabase } from '../apps/server/test/audit';
import { ROOT, loadConfig } from '../apps/server/src/config';
import { cryptoRng } from '../apps/server/src/services/identity';
import { CONTROL_PORT, GAME_PORT } from './ports';

const DATABASE = `data/e2e-${GAME_PORT}.db`;
const DATABASE_URL = `file:./${DATABASE}`;
for (const suffix of ['', '-journal', '-wal', '-shm']) {
  rmSync(resolve(ROOT, `${DATABASE}${suffix}`), { force: true });
}
execFileSync(process.execPath, [resolve(ROOT, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
  cwd: ROOT,
  env: { ...process.env, DATABASE_URL },
  stdio: 'inherit',
});

const faces: number[] = [];
const rng = {
  int(maxExclusive: number): number {
    const face = maxExclusive === 6 ? faces.shift() : undefined;
    return face === undefined ? cryptoRng.int(maxExclusive) : face - 1;
  },
};

const config = loadConfig({
  PORT: String(GAME_PORT),
  DATABASE_URL,
  RATE_LIMIT_FACTOR: '50',
  ABANDON_GRACE_MS: '3000',
  HOST_GRACE_MS: '2000',
});
/** O que teria chegado a cada navegador. Nada sai desta máquina. */
const sentNotices: { endpoint: string; kind: string }[] = [];
const pushSender: PushSender = {
  // Uma chave de verdade, gerada só para os testes: o navegador confere o formato.
  publicKey: generateVAPIDKeys().publicKey,
  send: ({ endpoint }, kind) => {
    sentNotices.push({ endpoint, kind });
    return Promise.resolve('SENT');
  },
};
let server = await startServer(config, { rng, pushSender });

interface Scenario {
  code: string;
  /** A ordem de jogada, por apelido. A primeira pessoa passa a ser a da vez. */
  order?: string[];
  players?: Record<string, { cash?: number; position?: number; jailed?: boolean }>;
  properties?: Record<string, { owner: string; level?: number; mortgaged?: boolean }>;
  /** Carta que sairá na próxima compra do baralho dela. */
  nextCard?: string;
  /** Só na mesa que tem festa. */
  festival?: string;
  /** Em que turno a partida está. */
  turn?: number;
  /** Quanto resta do prazo da decisão em curso, no modo com tempo. */
  turnMs?: number;
  /** Quanto resta da partida, no modo com tempo. */
  clockMs?: number;
}

/** Reescreve a partida salva e religa o servidor, como se ela sempre tivesse sido assim. */
function applyScenario({ code, order, players = {}, properties = {}, nextCard, festival, turn, turnMs, clockMs }: Scenario): void {
  const db = new Database(config.databaseFile);
  const row = db
    .prepare('SELECT g.id, g.state FROM Game g JOIN Room r ON r.currentGameId = g.id WHERE r.code = ?')
    .get(code) as { id: string; state: string };
  const state = JSON.parse(row.state) as GameState;
  const byName = (name: string) => Object.values(state.players).find((player) => player.name === name)!;
  if (order) {
    state.order = order.map((name) => byName(name).id);
    state.currentPlayerId = state.order[0]!;
  }
  for (const [name, change] of Object.entries(players)) {
    const player = byName(name);
    if (change.cash !== undefined) state.bank.cash += player.cash - change.cash;
    Object.assign(player, change);
  }
  for (const [id, { owner, level = 0, mortgaged = false }] of Object.entries(properties)) {
    state.properties[id] = { ownerId: byName(owner).id, level, mortgaged };
    state.bank.houses -= housesOf(level);
    state.bank.hotels -= hotelsOf(level);
  }
  for (const deck of Object.values(state.decks)) {
    if (nextCard && deck.draw.includes(nextCard)) deck.draw = [nextCard, ...deck.draw.filter((id) => id !== nextCard)];
  }
  if (festival) state.festival = festival;
  if (turn !== undefined) state.turn = turn;
  if (turnMs !== undefined) state.turnTimer = { remainingMs: turnMs, runningSince: null };
  if (clockMs !== undefined) state.clock = { remainingMs: clockMs, runningSince: null };
  if (state.phase === 'WAITING_FOR_ROLL' || state.phase === 'JAIL_DECISION') {
    state.phase = state.players[state.currentPlayerId]!.jailed ? 'JAIL_DECISION' : 'WAITING_FOR_ROLL';
  }
  const problems = findInvariantViolations(state);
  if (problems.length > 0) throw new Error(problems.join('; '));
  db.prepare('UPDATE Game SET state = ? WHERE id = ?').run(JSON.stringify(state), row.id);
  db.close();
}

async function restart(change?: () => void): Promise<void> {
  await server.close();
  change?.();
  server = await startServer(config, { rng, pushSender });
}

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const reply = (): void => void response.end('ok');
  if (url.pathname === '/dados') {
    faces.push(...(url.searchParams.get('faces') ?? '').split(',').map(Number));
    reply();
  } else if (url.pathname === '/dados/limpar') {
    faces.length = 0;
    reply();
  } else if (url.pathname === '/avisos') {
    response.end(JSON.stringify(sentNotices));
  } else if (url.pathname === '/reiniciar') {
    void restart().then(reply);
  } else if (url.pathname === '/espera') {
    // Quanto a mesa espera por quem está conectado e não age.
    void restart(() => void (config.idleGraceMs = Number(url.searchParams.get('ms')))).then(reply);
  } else if (url.pathname === '/oficial') {
    // O que está gravado, para comparar com o que cada janela mostra.
    const db = new Database(config.databaseFile, { readonly: true });
    const row = db
      .prepare('SELECT g.id, g.state FROM Game g JOIN Room r ON r.currentGameId = g.id WHERE r.code = ?')
      .get(url.searchParams.get('code')) as { id: string; state: string } | undefined;
    db.close();
    if (!row) {
      response.statusCode = 404;
      response.end('Sala sem partida.');
      return;
    }
    // Só esta partida: as de outros testes podem ter saldos montados de propósito, sem eventos.
    const problems = auditDatabase(config.databaseFile, row.id);
    response.end(JSON.stringify({ state: JSON.parse(row.state) as GameState, problems }));
  } else if (url.pathname === '/cenario') {
    void json(request)
      .then((scenario) => restart(() => applyScenario(scenario as Scenario)))
      .then(reply, (error: Error) => {
        response.statusCode = 500;
        response.end(error.message);
      });
  } else {
    reply();
  }
}).listen(CONTROL_PORT, '127.0.0.1');
