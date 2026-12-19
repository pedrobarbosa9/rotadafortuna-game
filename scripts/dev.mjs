/**
 * Sobe servidor e interface juntos, com recarga. A interface só abre depois que o servidor
 * responde, para a primeira tela já nascer conectada.
 */
import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = resolve(import.meta.dirname, '..');
const SERVER_PORT = process.env.DEV_SERVER_PORT ?? '3001';
const SERVER_URL = `http://localhost:${SERVER_PORT}`;

const children = [];

function start(workspace, script, args, env = {}) {
  const child = spawn(process.execPath, [resolve(ROOT, 'node_modules', script), ...args], {
    cwd: resolve(ROOT, 'apps', workspace),
    env: { ...process.env, ...env },
    // Sem entrada padrão: no Windows, o modo de observação do tsx a lê e trava o processo filho.
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  children.push(child);
  child.on('exit', (code) => stop(code ?? 0));
}

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    // No Windows, encerrar o pai não encerra os processos que ele abriu.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else child.kill('SIGTERM');
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

async function serverIsUp() {
  try {
    return (await fetch(`${SERVER_URL}/api/health`)).ok;
  } catch {
    return false;
  }
}

if (await serverIsUp()) {
  console.error(`Já existe um servidor na porta ${SERVER_PORT}. Feche-o ou defina DEV_SERVER_PORT.`);
  process.exit(1);
}
start('server', 'tsx/dist/cli.mjs', ['watch', '--clear-screen=false', 'src/index.ts'], { PORT: SERVER_PORT });
while (!(await serverIsUp())) await sleep(150);
start('web', 'vite/bin/vite.js', [], { SERVER_URL });
