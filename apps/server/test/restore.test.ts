import { execFile, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ROOT } from '../src/config';
import { auditDatabase } from './audit';
import { TestClient, inSync, pause, spawnServer, until } from './harness';
import { migrate } from './testDatabase';

const run = promisify(execFile);

let folder: string;
let file: string;
let child: ChildProcess | null = null;
const clients: TestClient[] = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'rota-restaura-'));
  file = join(folder, 'rota.db');
  migrate(file);
});
afterEach(async () => {
  for (const client of clients.splice(0)) client.socket.disconnect();
  await kill();
  await pause(100);
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const script = (name: string, ...args: string[]): Promise<{ stdout: string }> =>
  run(process.execPath, [resolve(ROOT, 'scripts', name), ...args], {
    env: { ...process.env, DATABASE_URL: `file:${file}`, LOG_FORMAT: 'text' },
  });

/** O programa de verdade, em outro processo. Devolve a porta. */
async function launch(): Promise<number> {
  child = spawnServer(file);
  let output = '';
  child.stdout!.on('data', (chunk: Buffer) => (output += chunk.toString()));
  await until(() => output.includes('no ar em'), 'servidor no ar', 20_000);
  return Number(/localhost:(\d+)/.exec(output)![1]);
}

/** Como o Gerenciador de Tarefas ou uma queda de luz: nada é arrumado na saída. */
async function kill(): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((done) => child!.once('exit', done));
  child.kill('SIGKILL');
  await exited;
}

async function connect(port: number): Promise<TestClient> {
  const client = new TestClient(port, {});
  clients.push(client);
  await client.ready;
  return client;
}

/** Uma partida em que o primeiro a jogar já lançou os dados, com uma cópia tirada nesse ponto e jogadas depois dela. */
async function playPastTheBackup(target: string): Promise<{ code: string; tokens: string[]; atBackup: string }> {
  const port = await launch();
  const [ana, bia] = [await connect(port), await connect(port)];
  const code = await ana.create('Ana');
  await bia.join(code, 'Bia');
  await ana.ok('game:start');
  await until(() => bia.game !== null, 'início da partida');
  const tokens = [ana.token, bia.token];

  await script('backup.mjs', target);
  const atBackup = JSON.stringify(ana.game);
  // Propostas não dependem de dado nem de vez: servem para o banco andar bem além da cópia.
  await bia.ok('room:leave');
  await until(() => ana.room!.status === 'FINISHED', 'fim da partida');
  await ana.ok('room:rematch');
  await ana.ok('player:update', { name: 'Depois' });
  return { code, tokens, atBackup };
}

describe('restaurar uma cópia no Windows', () => {
  it('sobre um banco com "-wal" e "-shm" mais novos, o jogo volta ao ponto da cópia, e não ao do WAL antigo', async () => {
    const target = join(folder, 'copia.db');
    const { code, tokens, atBackup } = await playPastTheBackup(target);
    await kill();
    // Sem isto o teste não provaria nada: as jogadas mais novas estão mesmo no arquivo ao lado.
    expect(readdirSync(folder)).toEqual(expect.arrayContaining(['rota.db-wal', 'rota.db-shm']));
    expect(readFileSync(`${file}-wal`).includes('Depois')).toBe(true);
    expect(readFileSync(target).includes('Depois')).toBe(false);

    const { stdout } = await script('restore.mjs', target);
    expect(stdout).toContain('1 sala(s)');
    expect(readdirSync(folder).filter((name) => name.startsWith('rota.db'))).toEqual(['rota.db']);

    const port = await launch();
    const [ana, bia] = [await connect(port), await connect(port)];
    await ana.resume(code, tokens[0]!);
    // Quem tinha saído depois da cópia está de volta na mesa.
    await bia.resume(code, tokens[1]!);
    expect(ana.room!.players.map(({ name }) => name)).toEqual(['Ana', 'Bia']);
    expect(JSON.stringify(ana.game)).toBe(atBackup);
    const [first] = [ana, bia].filter((client) => client.playerId === ana.game!.currentPlayerId);
    await first!.act({ type: 'ROLL' });
    await inSync(ana, bia);
    expect(auditDatabase(file)).toEqual([]);
  }, 60_000);

  it('o banco substituído fica guardado inteiro, com as últimas jogadas, e dá para desfazer', async () => {
    const target = join(folder, 'copia.db');
    const { code, tokens } = await playPastTheBackup(target);
    await kill();
    await script('restore.mjs', target);
    const [kept] = readdirSync(join(folder, 'backups'));
    expect(kept).toMatch(/^rota-antes-da-restauracao-.*\.db$/);

    await script('restore.mjs', join(folder, 'backups', kept!));
    const ana = await connect(await launch());
    await ana.resume(code, tokens[0]!);
    expect(ana.room).toMatchObject({ status: 'LOBBY' });
    expect(ana.room!.players.map(({ name }) => name)).toEqual(['Depois']);
  }, 60_000);

  it('com o jogo ligado, recusa e não toca em nada', async () => {
    const target = join(folder, 'copia.db');
    const { code } = await playPastTheBackup(target);
    await expect(script('restore.mjs', target)).rejects.toThrow(/O jogo está ligado/);
    expect(existsSync(`${file}.restaurando`)).toBe(false);
    const port = clients[0]!.socket.io.opts.port;
    const guest = await connect(Number(port));
    expect(await guest.ok('room:peek', { code })).toMatchObject({ hostName: 'Depois' });
  }, 60_000);

  it('recusa arquivo que não é um banco, banco de outro programa e o próprio banco em uso', async () => {
    const before = readFileSync(file);
    const fake = join(folder, 'falso.db');
    writeFileSync(fake, 'isto não é um banco de dados, só tem o nome');
    await expect(script('restore.mjs', fake)).rejects.toThrow(/não pode ser usada/);
    writeFileSync(fake, '');
    await expect(script('restore.mjs', fake)).rejects.toThrow(/não pode ser usada/);
    await expect(script('restore.mjs', file)).rejects.toThrow(/é o banco em uso/);
    await expect(script('restore.mjs', join(folder, 'sumiu.db'))).rejects.toThrow(/Não encontrei/);
    await expect(script('restore.mjs')).rejects.toThrow(/Diga qual cópia/);
    expect(readFileSync(file).equals(before)).toBe(true);
    expect(readdirSync(folder).sort()).toEqual(['falso.db', 'rota.db']);
  });

  it('com o banco atual danificado, guarda-o como está e sobe com a cópia', async () => {
    const target = join(folder, 'copia.db');
    await script('backup.mjs', target);
    writeFileSync(file, 'estragado');
    copyFileSync(target, `${file}-wal`);
    await script('restore.mjs', target);
    expect(readdirSync(folder).filter((name) => name.startsWith(basename(file)))).toEqual(['rota.db']);
    const ana = await connect(await launch());
    await ana.create('Ana');
    expect(readdirSync(join(folder, 'backups')).map((name) => name.replace(/^.*\.db/, '.db')).sort()).toEqual(['.db', '.db-wal']);
  }, 60_000);
});
