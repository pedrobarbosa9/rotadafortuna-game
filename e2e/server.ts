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
import { startServer } from '../apps/server/src/app';
import { ROOT, loadConfig } from '../apps/server/src/config';
import { cryptoRng } from '../apps/server/src/services/identity';
import { CONTROL_PORT, GAME_PORT } from './ports';

const DATABASE_URL = 'file:./data/e2e.db';
for (const suffix of ['', '-journal', '-wal', '-shm']) {
  rmSync(resolve(ROOT, `data/e2e.db${suffix}`), { force: true });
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
let server = await startServer(config, rng);

interface Scenario {
  code: string;
  players?: Record<string, { cash?: number; position?: number; jailed?: boolean }>;
  properties?: Record<string, { owner: string; level?: number; mortgaged?: boolean }>;
}

/** Reescreve a partida salva e religa o servidor, como se ela sempre tivesse sido assim. */
function applyScenario({ code, players = {}, properties = {} }: Scenario): void {
  const db = new Database(config.databaseFile);
  const row = db
    .prepare('SELECT g.id, g.state FROM Game g JOIN Room r ON r.currentGameId = g.id WHERE r.code = ?')
    .get(code) as { id: string; state: string };
  const state = JSON.parse(row.state) as GameState;
  const byName = (name: string) => Object.values(state.players).find((player) => player.name === name)!;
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
  if (state.phase === 'WAITING_FOR_ROLL' && state.players[state.currentPlayerId]!.jailed) state.phase = 'JAIL_DECISION';
  const problems = findInvariantViolations(state);
  if (problems.length > 0) throw new Error(problems.join('; '));
  db.prepare('UPDATE Game SET state = ? WHERE id = ?').run(JSON.stringify(state), row.id);
  db.close();
}

async function restart(change?: () => void): Promise<void> {
  await server.close();
  change?.();
  server = await startServer(config, rng);
}

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const reply = (): void => void response.end('ok');
  if (url.pathname === '/dados') {
    faces.push(...(url.searchParams.get('faces') ?? '').split(',').map(Number));
    reply();
  } else if (url.pathname === '/reiniciar') {
    void restart().then(reply);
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
