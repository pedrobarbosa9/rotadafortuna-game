import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { TestServer, inSync, startTable } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer().start();
});
afterEach(() => server.stop());

/** A auditoria só serve de prova se acusar o erro. Aqui o banco é adulterado de propósito. */
it('a auditoria contábil acusa saldo, posse e histórico adulterados', async () => {
  const { seats } = await startTable(server, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  server.dice.next(3, 4);
  await first.act({ type: 'ROLL' });
  await first.act({ type: 'BUY' });
  await inSync(first, second);
  expect(server.audit()).toEqual([]);

  const db = new Database(server.databaseFile);
  const { state } = db.prepare('SELECT state FROM Game').get() as { state: string };
  const tamper = (change: (copy: typeof first.game & object) => void): string[] => {
    const copy = JSON.parse(state) as typeof first.game & object;
    change(copy);
    db.prepare('UPDATE Game SET state = ?').run(JSON.stringify(copy));
    const problems = server.audit();
    db.prepare('UPDATE Game SET state = ?').run(state);
    return problems;
  };
  // Dinheiro que muda de mãos sem evento conserva o total: só a soma dos eventos percebe.
  const moved = tamper((copy) => {
    copy.players[first.playerId]!.cash -= 50_000;
    copy.players[second.playerId]!.cash += 50_000;
  });
  expect(moved).toHaveLength(2);
  expect(tamper((copy) => (copy.properties['rio-vermelho']!.ownerId = second.playerId))).not.toEqual([]);
  db.prepare("DELETE FROM GameEvent WHERE type = 'MONEY'").run();
  db.close();
  expect(server.audit()).not.toEqual([]);
});
