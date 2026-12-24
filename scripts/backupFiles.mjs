import { existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Os nomes que o próprio jogo dá: a cópia do dia no Windows e no Linux, e o banco que uma restauração deixou de lado,
 * com o "-wal" dele se estava danificado.
 */
export const BACKUP_NAME =
  /^(rota-(antes-da-restauracao-)?\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.db(-wal)?|rota-\d{8}-\d{6}\.db|.+\.antes-restauracao-[\w-]+)$/;

/** Só as cópias feitas pelo backup, que são as que provam que ele funciona. */
const DAILY_COPY = /^rota-(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}|\d{8}-\d{6})\.db$/;

/** A cópia mais recente da pasta, ou null. */
export function newestBackup(folder) {
  if (!existsSync(folder)) return null;
  const copies = readdirSync(folder)
    .filter((name) => DAILY_COPY.test(name))
    .map((name) => ({ file: resolve(folder, name), at: statSync(resolve(folder, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  return copies[0] ?? null;
}
