/**
 * O mesmo que `npm start`, mas guardando em arquivo tudo o que o servidor escreve, inclusive por que ele parou.
 *
 * Uso: npm run start:log
 *
 * O log fica em data/logs/rota.log. Passando de 5 MB vira rota.log.1, e são guardados três. Fechar a janela, uma
 * queda e um desligamento normal ficam registrados. Se o computador apagar, não dá tempo: a próxima vez avisa.
 */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT, logLine } from './common.mjs';

const FOLDER = resolve(ROOT, process.env.LOG_DIR ?? 'data/logs');
const FILE = resolve(FOLDER, 'rota.log');
const MAX_BYTES = Number(process.env.LOG_MAX_BYTES ?? 5 * 1024 * 1024);
const KEPT_FILES = 3;
const ENDED = 'Fim da execução';

mkdirSync(FOLDER, { recursive: true });
let size = existsSync(FILE) ? statSync(FILE).size : 0;

function rotate() {
  rmSync(`${FILE}.${KEPT_FILES}`, { force: true });
  for (let i = KEPT_FILES - 1; i >= 1; i--) if (existsSync(`${FILE}.${i}`)) renameSync(`${FILE}.${i}`, `${FILE}.${i + 1}`);
  renameSync(FILE, `${FILE}.1`);
  size = 0;
}

/** Grava na hora, e não em blocos: a última linha é justamente a que interessa quando algo cai. */
function write(line) {
  // Em JSON cada registro já diz a hora.
  const text = `${line.startsWith('{') ? line : `${new Date().toLocaleString('sv-SE')} ${line}`}\n`;
  if (size > 0 && size + Buffer.byteLength(text) > MAX_BYTES) rotate();
  appendFileSync(FILE, text);
  size += Buffer.byteLength(text);
}

function note(level, message) {
  const line = logLine(level, message);
  write(line);
  console[level === 'error' ? 'error' : 'log'](line);
}

const lastLine = size > 0 ? readFileSync(FILE, 'utf8').trimEnd().split('\n').at(-1) : '';
if (lastLine && !lastLine.includes(ENDED)) {
  note('error', 'A execução anterior não registrou o fim: o computador foi desligado ou o programa foi encerrado à força.');
}
note('info', `Início da execução. Log em ${FILE}`);

const migration = spawnSync(process.execPath, [resolve(ROOT, 'scripts/migrate.mjs')], { cwd: ROOT, encoding: 'utf8' });
for (const line of `${migration.stdout}${migration.stderr}`.split(/\r?\n/).filter(Boolean)) {
  write(line);
  console.log(line);
}
if (migration.status !== 0) {
  note('error', `${ENDED}: o banco não pôde ser preparado, e o servidor não chegou a iniciar.`);
  process.exit(1);
}

const child = spawn(process.execPath, [resolve(ROOT, 'apps/server/dist/index.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
for (const [stream, output] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
  createInterface({ input: stream }).on('line', (line) => {
    write(line);
    output.write(`${line}\n`);
  });
}

// Ctrl+C e o fechamento da janela chegam aos dois processos. Quem se desliga é o servidor; aqui só se espera por ele.
for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM']) {
  process.on(signal, () => {
    write(logLine('info', `Recebido o pedido de parada (${signal}).`));
    if (signal === 'SIGTERM') child.kill(signal);
  });
}

child.on('error', (error) => {
  note('error', `${ENDED}: o servidor não pôde ser iniciado (${error.message}).`);
  process.exit(1);
});
child.on('close', (code, signal) => {
  if (code === 0) note('info', `${ENDED}: desligamento normal.`);
  else note('error', `${ENDED}: o servidor caiu (${signal ? `sinal ${signal}` : `código ${code}`}). O motivo, se houver, está nas linhas acima.`);
  process.exit(code === 0 ? 0 : 1);
});
