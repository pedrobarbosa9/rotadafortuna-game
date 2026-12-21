import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';
import { ROOT } from '../src/config';

/** A regra é um texto que o ESLint interpreta: um erro nele a desligaria sem ninguém perceber. */
it('o lint recusa escrita no banco fora de transação, e só ela', async () => {
  const eslint = new ESLint({ cwd: ROOT });
  const problems = async (code: string): Promise<number> => {
    const [result] = await eslint.lintText(`export async function run(db, tx, rooms) {\n${code}\n}\n`, {
      filePath: resolve(ROOT, 'apps/server/src/database/exemplo.ts'),
    });
    return result!.messages.filter(({ ruleId }) => ruleId === 'no-restricted-syntax').length;
  };

  expect(await problems('await db.room.deleteMany({});')).toBe(1);
  expect(await problems('await this.db.game.update({ where: {}, data: {} });')).toBe(1);
  expect(await problems('await db.$executeRaw`DELETE FROM Room`;')).toBe(1);
  expect(await problems('await db.$transaction([db.room.create({ data: {} })]);')).toBe(1);

  expect(await problems('await db.$transaction([db.room.create({ data: {} }), db.game.create({ data: {} })]);')).toBe(0);
  expect(await problems('await db.$transaction((tx) => tx.room.deleteMany({}));')).toBe(0);
  expect(await problems('await tx.game.create({ data: {} });')).toBe(0);
  expect(await problems('await db.room.findMany({}); this.rooms.delete(1);')).toBe(0);
}, 60_000);
