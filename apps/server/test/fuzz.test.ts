import type { Ack, ClientToServerEvents } from '@rota/shared';
import { DEFAULT_SETTINGS } from '@rota/game-engine';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestServer, inSync, startTable, until, type Table, type TestClient } from './harness';

/** Mensagens estragadas de todo jeito, direto no socket. O servidor recusa com educação, não conta nada e segue de pé. */

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Path = (string | number)[];

const rules = DEFAULT_SETTINGS.rules as unknown as Json;
const side = { cash: 10_000, propertyIds: ['umarizal'], cardIds: ['op-habeas-corpus'] };

/** Uma mensagem boa de cada tipo, em que se mexe. O compilador cobra as que faltarem. */
const SAMPLES = {
  'clock:read': null,
  'room:create': { name: 'Zé', password: 'senha boa', settings: { ...DEFAULT_SETTINGS, rules } },
  'room:peek': { code: 'ABC234' },
  'room:join': { code: 'ABC234', name: 'Zé', password: 'senha boa' },
  'room:resume': { code: 'ABC234', token: 'x'.repeat(43) },
  'room:spectate': { code: 'ABC234', password: 'senha boa' },
  'room:react': { reaction: 'gostei' },
  'room:leave': null,
  'room:settings': { ...DEFAULT_SETTINGS, rules },
  'room:bot-pace': { botDelayMs: 1_000 },
  'room:bot-level': { botLevel: 'CALM' },
  'room:password': { password: 'senha boa' },
  'room:add-bot': null,
  'room:rematch': null,
  'player:update': { name: 'Zé', color: 'coral', pawn: 'capivara', ready: true },
  'player:remove-absent': { playerId: 'alguém' },
  'player:kick': { playerId: 'alguém' },
  'player:bot-takeover': { playerId: 'alguém' },
  'player:looking': { isLooking: true },
  'push:key': null,
  'push:subscribe': { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
  'push:unsubscribe': { endpoint: 'https://fcm.googleapis.com/fcm/send/x' },
  'game:start': null,
  'game:end-bots': null,
  'game:sync': null,
  'game:replay': null,
  'game:history': { beforeSeq: 10 },
  'game:action': { gameId: 'g', requestId: 'pedido-1', expectedStep: 1, action: { type: 'BID', amount: 10_000 } },
} satisfies Record<keyof ClientToServerEvents, Json>;

type EventName = keyof ClientToServerEvents;
const messages: [EventName, Json][] = [
  ...(Object.entries(SAMPLES) as [EventName, Json][]).filter(([, sample]) => sample !== null),
  ['game:action', { gameId: 'g', requestId: 'pedido-2', action: { type: 'BUILD', propertyId: 'umarizal' } }],
  ['game:action', { gameId: 'g', requestId: 'pedido-3', action: { type: 'ACCEPT_TRADE', tradeId: 't1', acknowledgeMortgages: true } }],
  ['game:action', { gameId: 'g', requestId: 'pedido-5', action: { type: 'SET_FOR_SALE', propertyId: 'umarizal', isOn: true } }],
  ['game:action', { gameId: 'g', requestId: 'pedido-4', action: { type: 'PROPOSE_TRADE', toId: 'p', offer: side, request: side, acknowledgeMortgages: true } }],
];

/** Onde null quer dizer alguma coisa: sem limite de tempo, sem meta e sem senha. */
const NULLABLE = new Set(['timeLimitMinutes', 'goalPercent', 'room:password']);

/** O caminho de cada valor e de cada objeto da mensagem. */
function pathsIn(value: Json, path: Path = []): { path: Path; value: Json }[] {
  const children = value !== null && typeof value === 'object' ? Object.entries(value) : [];
  return [{ path, value }, ...children.flatMap(([key, child]) => pathsIn(child as Json, [...path, Array.isArray(value) ? Number(key) : key]))];
}

/** Uma cópia com um valor trocado. Escrever `x['__proto__'] = y` mudaria o tipo do objeto, e o campo não seria enviado. */
function withValue(root: unknown, [key, ...rest]: Path, value: unknown): unknown {
  if (key === undefined) return value;
  const copy: object = Array.isArray(root) ? [...(root as unknown[])] : Object.defineProperties({}, Object.getOwnPropertyDescriptors(root as object));
  const old: unknown = Object.getOwnPropertyDescriptor(copy, key)?.value;
  return Object.defineProperty(copy, key, { value: withValue(old, rest, value), enumerable: true, configurable: true, writable: true });
}

let server: TestServer;
let table: Table;
let attacker: TestClient;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  server = await new TestServer().start();
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  table = await startTable(server, ['Ana', 'Bia', 'Caio']);
  attacker = table.seats[1]!;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

const LEAK = /prisma|sqlite|zod|node_modules|\.tsx?\b|\bat \w+ \(|undefined|\[object|stack/i;

function expectPolite(event: string, payload: unknown, ack: Ack<unknown>): void {
  if (ack.ok) return;
  const what = `${event} ${JSON.stringify(payload)?.slice(0, 200)}`;
  expect(ack.error.code, what).not.toBe('INTERNAL');
  expect(ack.error.message, what).not.toMatch(LEAK);
  expect(Object.keys(ack.error).sort(), what).toEqual(['code', 'message']);
}

/** A mesa atacada continua jogando, e o banco continua fechando. */
async function expectTableAlive(): Promise<void> {
  const [first] = table.seats as [TestClient];
  const { version } = first.game!;
  server.dice.next(1, 2);
  await first.act({ type: 'ROLL' });
  expect(first.game!.version).toBeGreaterThan(version);
  expect(server.audit()).toEqual([]);
  expect(logged.mock.calls.flat().join('\n')).toBe('');
}

describe('mensagens estragadas', () => {
  it('cada campo de cada mensagem, com cada tipo de lixo, é recusado pelo formato', async () => {
    let tried = 0;
    const refuse = async (event: EventName, payload: unknown, what: string): Promise<void> => {
      tried += 1;
      const ack = await attacker.send(event, payload);
      expect(ack.ok ? 'aceita' : ack.error.code, `${event}: ${what}`).toBe('INVALID_PAYLOAD');
      expectPolite(event, payload, ack);
    };
    for (const [event, sample] of messages) {
      // Se a mensagem sem estrago já fosse recusada, o resto não provaria nada.
      const whole = await attacker.send(event, sample);
      expect(whole.ok ? 'aceita' : whole.error.code, event).not.toBe('INVALID_PAYLOAD');
      for (const junk of [null, 7, 'texto', true, [], [sample]]) await refuse(event, junk, `mensagem inteira virou ${JSON.stringify(junk).slice(0, 40)}`);
      for (const { path, value } of pathsIn(sample)) {
        const where = path.join('.') || 'raiz';
        const canBeNull = NULLABLE.has(event) || NULLABLE.has(String(path.at(-1)));
        const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);
        if (isObject) await refuse(event, withValue(sample, path, { ...value, saldo: 1 }), `campo a mais em ${where}`);
        if (path.length === 0) continue;
        const junk: unknown[] = [{ lixo: true }, 'x'.repeat(5_000)];
        if (!Array.isArray(value)) junk.push([value]);
        if (typeof value === 'number') junk.push(-1, 1.5, 1e300, String(value));
        // O JSON manda NaN e Infinity como null.
        if (typeof value === 'number' && !canBeNull) junk.push(Number.NaN, Number.POSITIVE_INFINITY);
        if (typeof value === 'string') junk.push(7);
        // Quem entra pode digitar qualquer senha: a errada é recusada por ser errada.
        const isGuess = path.at(-1) === 'password' && (event === 'room:join' || event === 'room:spectate');
        if (typeof value === 'string' && !isGuess) junk.push('');
        if (typeof value === 'boolean') junk.push('true', 1);
        for (const bad of junk) await refuse(event, withValue(sample, path, bad), `${where} virou ${JSON.stringify(bad).slice(0, 40)}`);
        if (!canBeNull) await refuse(event, withValue(sample, path, null), `${where} virou null`);
      }
    }
    expect(tried).toBeGreaterThan(700);
    await expectTableAlive();
  });

  it('qualquer mistura de valores, inclusive as que passam no formato, nunca vira erro interno', async () => {
    const nasty = fc.oneof(
      fc.constantFrom<unknown>(null, Number.NaN, Number.NEGATIVE_INFINITY, -1, 0, 1.5, 2 ** 53, '', ' ', '\u0000', '__proto__', 'constructor', 'toString', '\u202e', 'é'.normalize('NFD'), '👨‍👩‍👧'),
      fc.jsonValue({ maxDepth: 3 }),
      fc.string({ maxLength: 40, unit: 'binary' }),
      fc.constantFrom('BUY', 'END_TURN', 'umarizal', 'coral', 'salvador', 'op-bolao'),
    );
    const change = fc.record({ pick: fc.nat(1_000), value: nasty, key: fc.option(fc.constantFrom('type', 'amount', 'playerId', 'saldo', '__proto__'), { nil: null }) });
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...messages), fc.array(change, { minLength: 1, maxLength: 4 }), fc.boolean(), async ([event, sample], changes, isReal) => {
        // Metade com a partida de verdade: o resto da mensagem passa, e o lixo chega até as regras.
        let payload: unknown = event === 'game:action' && isReal ? { ...(sample as object), gameId: attacker.game!.id, expectedStep: attacker.game!.step } : sample;
        for (const { pick, value, key } of changes) {
          const places = pathsIn(payload as Json);
          const { path, value: old } = places[pick % places.length]!;
          // O JSON não leva campos com nome em uma lista.
          const canHoldKey = old !== null && typeof old === 'object' && !Array.isArray(old);
          payload = withValue(payload as Json, key && canHoldKey ? [...path, key] : path, value);
          if (payload === null || typeof payload !== 'object') break;
        }
        expectPolite(event, payload, await attacker.send(event, payload));
      }),
      { numRuns: 400 },
    );
    expect(attacker.socket.connected).toBe(true);
  });

  it('um campo chamado __proto__ é um campo a mais como outro qualquer', async () => {
    for (const [event, sample] of messages) {
      const payload = withValue(sample, ['__proto__'], { isBot: true, ok: true });
      expect(JSON.stringify(payload)).toContain('"__proto__":{"isBot":true');
      const ack = await attacker.send(event, payload);
      expect(ack.ok ? 'aceita' : ack.error.code, event).toBe('INVALID_PAYLOAD');
      expectPolite(event, payload, ack);
    }
    expect(({} as { isBot?: boolean }).isBot).toBeUndefined();
    await expectTableAlive();
  });

  it('sem pedido de resposta, com argumentos a mais e com nomes que não existem', async () => {
    const raw = attacker.socket as unknown as { emit(event: string, ...args: unknown[]): void };
    for (const name of ['toString', '__proto__', 'constructor', 'room:apagar', '', 'x'.repeat(2_000)]) raw.emit(name, { a: 1 }, () => undefined);
    for (const [event, sample] of messages) {
      raw.emit(event);
      raw.emit(event, sample, sample, sample);
      raw.emit(event, () => undefined, 3);
    }
    await attacker.ok('game:sync');
    expect(attacker.socket.connected).toBe(true);
    await expectTableAlive();
  });

  it('pacotes que nem mensagem são derrubam só quem os mandou', async () => {
    const [first] = table.seats as [TestClient];
    const packets = await fc.sample(fc.oneof(fc.string({ maxLength: 60, unit: 'binary' }), fc.uint8Array({ maxLength: 60 }), fc.constantFrom('42["game:action",', '451-["x",{"_placeholder":true,"num":9}]', '4', '9', '42[]', '42{"a":1}')), { numRuns: 40 });
    for (const packet of packets) {
      const visitor = await server.client();
      const { transport } = visitor.socket.io.engine as unknown as { transport: { ws: WebSocket } };
      transport.ws.send(packet);
    }
    const heavy = await server.client();
    const isGone = until(() => !heavy.socket.connected, 'mensagem enorme derruba a conexão');
    heavy.socket.emit('room:peek', { code: 'x'.repeat(100_000) }, () => undefined);
    await isGone;
    await first.ok('game:sync');
    await inSync(...table.seats);
    await expectTableAlive();
  });
});
