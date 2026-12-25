import { createGame, createRuleset } from '@rota/game-engine';
import { MAX_PUSH_TARGETS, isPushEndpoint, type NoticeKind, type PushTarget } from '@rota/shared';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { noticesFor } from '../src/game/tableNotices';
import type { PushOutcome } from '../src/services/push';
import { TestServer, inSync, settingsWith, startTable, until, type TestClient } from './harness';

const targetOf = (name: string): PushTarget => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  p256dh: 'B'.repeat(87),
  auth: 'a'.repeat(22),
});

let server: TestServer;
let sent: string[];
let answer: () => Promise<PushOutcome>;
beforeEach(async () => {
  sent = [];
  answer = () => Promise.resolve('SENT');
  server = new TestServer();
  server.pushSender = {
    publicKey: 'chave-publica',
    send: ({ endpoint }, kind) => {
      sent.push(`${endpoint.split('/').at(-1)}:${kind}`);
      return answer();
    },
  };
  await server.start();
});
afterEach(() => server.stop());

const stored = (): string[] => {
  const db = new Database(server.databaseFile, { readonly: true });
  const rows = db.prepare('SELECT endpoint FROM PushTarget ORDER BY endpoint').all() as { endpoint: string }[];
  db.close();
  return rows.map(({ endpoint }) => endpoint.split('/').at(-1)!);
};
const lookAway = (client: TestClient): Promise<unknown> => client.ok('player:looking', { isLooking: false });

describe('avisos fora da tela', () => {
  it('só vão para quem pediu e não está olhando, e dizem apenas o que houve', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    expect(await second.ok('push:key')).toBe('chave-publica');
    await second.ok('push:subscribe', targetOf('segundo'));
    await third.ok('push:subscribe', targetOf('terceiro'));
    await lookAway(second);

    server.dice.next(1, 2, 1, 3);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    expect(sent).toEqual([]);
    await first.act({ type: 'END_TURN' });
    await until(() => sent.length === 1, 'aviso da vez');
    expect(sent).toEqual(['segundo:TURN']);

    // De volta à mesa, e ainda na própria vez: nada de novo a dizer.
    await second.ok('player:looking', { isLooking: true });
    await inSync(first, second, third);
    await second.act({ type: 'ROLL' });
    await third.ok('player:looking', { isLooking: true });
    expect(sent).toEqual(['segundo:TURN']);
  });

  it('chegam a quem perdeu a conexão: proposta, leilão e fim', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio'], settingsWith({ auctionOnDecline: true }));
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    await third.ok('push:subscribe', targetOf('terceiro'));
    third.socket.disconnect();
    await until(() => first.room!.players.some(({ connected }) => !connected), 'queda');

    server.dice.next(1, 2, 3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    const nothing = { cash: 0, propertyIds: [], cardIds: [] };
    const offer = { ...nothing, propertyIds: ['umarizal'] };
    await first.act({ type: 'PROPOSE_TRADE', toId: third.playerId, offer, request: { ...nothing, cash: 20_000 }, acknowledgeMortgages: false });
    await until(() => sent.includes('terceiro:TRADE'), 'aviso de proposta');
    await first.act({ type: 'END_TURN' });
    await inSync(first, second);
    await second.act({ type: 'ROLL' });
    await second.act({ type: 'DECLINE_PURCHASE' });
    await until(() => sent.includes('terceiro:AUCTION'), 'aviso de leilão');
    await first.ok('room:leave');
    await second.ok('room:leave');
    await until(() => sent.includes('terceiro:OVER'), 'aviso de fim');
    expect(sent.filter((notice) => notice === 'terceiro:OVER')).toHaveLength(1);
  });

  it('a inscrição some do banco quando a pessoa sai, quando desliga e quando o navegador a desfez', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    await first.ok('push:subscribe', targetOf('primeiro'));
    await second.ok('push:subscribe', targetOf('segundo'));
    await third.ok('push:subscribe', targetOf('terceiro'));
    expect(stored()).toEqual(['primeiro', 'segundo', 'terceiro']);

    await third.ok('push:unsubscribe', { endpoint: targetOf('terceiro').endpoint });
    expect(stored()).toEqual(['primeiro', 'segundo']);
    answer = () => Promise.resolve('GONE');
    await lookAway(second);
    await first.ok('room:leave');
    await until(() => stored().length === 0, 'inscrições apagadas');
  });

  it('uma falha do serviço de push não atrapalha a jogada nem leva o endereço para o log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answer = () => Promise.reject(new Error('O serviço de push respondeu 500.'));
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    await second.ok('push:subscribe', targetOf('segundo'));
    await lookAway(second);
    server.dice.next(1, 2, 1, 3);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    await first.act({ type: 'END_TURN' });
    await until(() => log.mock.calls.length > 0, 'registro da falha');
    expect(log.mock.calls.flat().join('\n')).not.toMatch(/googleapis|segundo|Bia/);
    await inSync(first, second);
    await second.act({ type: 'ROLL' });
    expect(server.audit()).toEqual([]);
    log.mockRestore();
  });

  it('sobrevive ao religar, e cada pessoa guarda poucos aparelhos', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    for (const name of ['a', 'b', 'c', 'd', 'd']) await second.ok('push:subscribe', targetOf(name));
    expect(stored()).toHaveLength(MAX_PUSH_TARGETS);
    expect(stored()).toEqual(['b', 'c', 'd']);
    await server.close();
    await server.start();
    const back = await server.client();
    await back.ok('room:resume', { code, token: first.token }, () => undefined);
    await back.ok('room:leave');
    await until(() => sent.length === 3, 'aviso aos três aparelhos');
    expect(new Set(sent)).toEqual(new Set(['b:OVER', 'c:OVER', 'd:OVER']));
  });

  it('avisa 30 segundos antes do prazo, uma vez, e não se a pessoa jogou', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ timeLimitMinutes: 30 }));
    const first = seats[0]!;
    await first.ok('push:subscribe', targetOf('primeiro'));
    await lookAway(first);
    const waits = vi.spyOn(globalThis, 'setTimeout');
    server.dice.next(1, 2);
    await first.act({ type: 'ROLL' });
    const { remainingMs } = first.game!.turnTimer!;
    const soon = waits.mock.calls.find(([, delay]) => Math.abs(delay! - (remainingMs - 30_000)) < 500);
    expect(soon).toBeDefined();
    (soon![0] as () => void)();
    expect(sent).toEqual(['primeiro:SOON']);
    waits.mockRestore();
  });

  it('sem chaves, o servidor não oferece avisos', async () => {
    const plain = await new TestServer().start();
    const client = await plain.client();
    await client.create('Ana');
    expect(await client.ok('push:key')).toBeNull();
    expect(await client.refused('push:subscribe', targetOf('x'))).toBe('NOT_ALLOWED');
    await plain.stop();
  });

  it('quem não tem lugar na sala não inscreve nada', async () => {
    const visitor = await server.client();
    expect(await visitor.refused('push:subscribe', targetOf('x'))).toBe('NOT_IN_ROOM');
    expect(await visitor.refused('player:looking', { isLooking: false })).toBe('NOT_IN_ROOM');
  });
});

describe('endereço de push', () => {
  it('só os serviços dos navegadores: o servidor não vira ponte para a rede interna', async () => {
    for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) {
      expect([good, isPushEndpoint(good)]).toEqual([good, true]);
    }
    const bad = [
      'http://fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'https://localhost:3001/metrics',
      'https://fcm.googleapis.com:8443/x',
      'https://fcm.googleapis.com.exemplo.net/x',
      'https://x@fcm.googleapis.com/x',
      'https://fcm.googleapis.com@127.0.0.1/x',
      'https://xpush.apple.com/x',
      'file:///etc/passwd',
      'nada',
    ];
    for (const url of bad) expect([url, isPushEndpoint(url)]).toEqual([url, false]);
    const client = await server.client();
    await client.create('Ana');
    expect(await client.refused('push:subscribe', { ...targetOf('x'), endpoint: 'https://127.0.0.1/x' })).toBe('INVALID_PAYLOAD');
    expect(await client.refused('push:subscribe', { ...targetOf('x'), auth: 'curto' })).toBe('INVALID_PAYLOAD');
  });
});

describe('quem é avisado do quê', () => {
  const rng = { int: () => 0 };
  const players = (['a', 'b', 'c'] as const).map((id, i) => ({ id, name: id, color: (['coral', 'azul', 'verde'] as never[])[i]!, pawn: 'jangada' as never }));
  const { state } = createGame({ id: 'g', ruleset: createRuleset(settingsWith().rules), timeLimitMs: null, worthGoal: null, players }, { rng, now: 0 });
  const kinds = (notices: Map<string, NoticeKind>): Record<string, NoticeKind> => Object.fromEntries(notices);

  it('a vez avisa uma vez só, e o fim avisa a todos os que começaram', () => {
    const current = state.currentPlayerId;
    expect(kinds(noticesFor(null, state, []))).toEqual({ [current]: 'TURN' });
    expect(kinds(noticesFor(state, { ...state, version: 9 }, []))).toEqual({});
    const over = { ...state, phase: 'GAME_OVER' as const };
    expect(kinds(noticesFor(state, over, []))).toEqual({ a: 'OVER', b: 'OVER', c: 'OVER' });
    expect(kinds(noticesFor(over, over, []))).toEqual({});
  });
});

describe('configuração', () => {
  it('as três variáveis andam juntas', () => {
    expect(loadConfig({}).pushKeys).toBeNull();
    const env = { VAPID_PUBLIC_KEY: 'p', VAPID_PRIVATE_KEY: 's', VAPID_SUBJECT: 'https://jogo.example' };
    expect(loadConfig(env).pushKeys).toEqual({ publicKey: 'p', privateKey: 's', subject: 'https://jogo.example' });
    expect(() => loadConfig({ ...env, VAPID_PRIVATE_KEY: '' })).toThrow(/VAPID/);
    expect(() => loadConfig({ ...env, VAPID_SUBJECT: 'jogo.example' })).toThrow(/VAPID/);
  });
});
