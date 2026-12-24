import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ROOT } from '../src/config';

/** O script do Agendador de Tarefas só existe para o Windows. O do Linux é o deploy/scripts/backup.sh. */
describe.skipIf(process.platform !== 'win32')('backup diário no Windows', () => {
  let folder: string;
  let backups: string;

  /** Uma instalação de mentira: o script de verdade, com um `db:backup` que só diz se deu certo. */
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'rota-diario-'));
    backups = join(folder, 'data/backups');
    mkdirSync(backups, { recursive: true });
    mkdirSync(join(folder, 'scripts'));
    for (const name of ['daily-backup.ps1', 'prune-backups.mjs', 'backupFiles.mjs']) copyFileSync(resolve(ROOT, 'scripts', name), join(folder, 'scripts', name));
    writeFileSync(join(folder, 'scripts/common.mjs'), `export const DATABASE = ${JSON.stringify(join(folder, 'data/rota.db'))};\nexport const fail = (text) => { console.error(text); process.exit(1); };`);
    backupThat('console.log("Backup conferido.")');
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

  function backupThat(code: string): void {
    writeFileSync(join(folder, 'backup.mjs'), code);
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ scripts: { 'db:backup': 'node backup.mjs', 'db:prune': 'node scripts/prune-backups.mjs' } }));
  }

  function copyAged(name: string, days: number): string {
    const file = join(backups, name);
    writeFileSync(file, 'cópia');
    const at = new Date(Date.now() - days * 86_400_000);
    utimesSync(file, at, at);
    return name;
  }

  const run = (...args: string[]): Promise<{ code: number; output: string }> =>
    new Promise((done) => {
      const script = join(folder, 'scripts/daily-backup.ps1');
      execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], (error, stdout, stderr) =>
        done({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
      );
    });
  const kept = (): string[] => readdirSync(backups).filter((name) => name !== 'backup.log').sort();

  it('nenhuma cópia chega aos 7 dias, porque a próxima limpeza é só amanhã', async () => {
    const recent = copyAged('rota-2026-01-03_04-00-00.db', 5.9);
    copyAged('rota-2026-01-02_04-00-00.db', 6.05);
    copyAged('rota-antes-da-restauracao-2026-01-01_04-00-00.db', 6.9);
    copyAged('rota-antes-da-restauracao-2026-01-01_04-00-00.db-wal', 6.9);
    const mine = copyAged('minha-copia.db', 400);
    expect(await run()).toMatchObject({ code: 0 });
    expect(kept()).toEqual([mine, recent]);
    expect(readFileSync(join(backups, 'backup.log'), 'utf8')).toContain('Cópias antigas apagadas: 3.');
  });

  it('se a cópia de hoje falhar, as antigas ficam', async () => {
    const old = copyAged('rota-2026-01-01_04-00-00.db', 40);
    backupThat('console.error("disco cheio"); process.exit(1)');
    expect(await run()).toMatchObject({ code: 1 });
    expect(kept()).toEqual([old]);
    expect(readFileSync(join(backups, 'backup.log'), 'utf8')).toContain('FALHOU: disco cheio');
  });

  it('se a limpeza falhar, a cópia de hoje fica e o registro diz o que houve', async () => {
    const old = copyAged('rota-2026-01-01_04-00-00.db', 40);
    writeFileSync(join(folder, 'scripts/prune-backups.mjs'), 'console.error("arquivo em uso"); process.exit(1)');
    expect(await run()).toMatchObject({ code: 1 });
    expect(kept()).toEqual([old]);
    expect(readFileSync(join(backups, 'backup.log'), 'utf8')).toMatch(/Backup conferido\. A limpeza das antigas FALHOU: arquivo em uso/);
  });

  it('recusa um prazo de um dia, que apagaria a cópia recém-feita', async () => {
    const old = copyAged('rota-2026-01-01_04-00-00.db', 40);
    expect((await run('-KeepDays', '1')).code).not.toBe(0);
    expect(kept()).toEqual([old]);
  });
});
