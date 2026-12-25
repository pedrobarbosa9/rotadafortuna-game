import { applyAction, createGame, toPublicState } from '@rota/game-engine';
import { chooseBotMove, rulesetWith, seededRng } from '@rota/game-engine/testing';
import { MAX_PLAYERS, PAWNS, PLAYER_COLORS, type ServerToClientEvents } from '@rota/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { TestServer, inSync, startTable, until, type TestClient } from './harness';
import { SERVER_EVENT_SCHEMAS, problemWith } from './serverEvents';

let server: TestServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

/** O encanamento da conexão, por baixo do que a biblioteca mostra. */
interface RawSocket {
  bytesRead: number;
  pause(): void;
}
const wireOf = (client: TestClient): RawSocket =>
  (client.socket.io.engine.transport as unknown as { ws: { _socket: RawSocket } }).ws._socket;

describe('avisos do servidor', () => {
  it('cada tipo de aviso é provocado de verdade e obedece ao formato dele', async () => {
    server = await new TestServer({ abandonGraceMs: 0, idleGraceMs: 0 }).start();
    const seen = new Set<string>();
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [ana, bia, caio] = [seats[0]!, seats[1]!, seats[2]!];
    for (const client of seats) client.socket.onAny((event: string) => seen.add(event));
    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    await ana.act({ type: 'BUY' });
    await bia.ok('room:react', { reaction: 'boaCompra' });
    // A mesma pessoa em outra aba, alguém que cai e alguém que a mesa deixa de esperar.
    const otherTab = await server.client();
    await otherTab.resume(code, ana.token);
    caio.socket.disconnect();
    await otherTab.act({ type: 'END_TURN' });
    await otherTab.ok('player:remove-absent', { playerId: bia.playerId });
    await until(() => seen.size === Object.keys(SERVER_EVENT_SCHEMAS).length, 'todos os avisos');
    expect([...seen].sort()).toEqual((Object.keys(SERVER_EVENT_SCHEMAS) as (keyof ServerToClientEvents)[]).sort());
  });

  it('a conferência acusa aviso sem esquema, campo a mais e a ordem dos baralhos', async () => {
    expect(problemWith('game:festa', [])).toMatch(/sem esquema/);
    expect(problemWith('session:removed', [{ reason: 'KICKED', token: 'x' }])).toMatch(/token/);
    const { state } = createGame(
      {
        id: 'x',
        ruleset: rulesetWith(),
        timeLimitMs: null,
        worthGoal: null,
        players: ['Ana', 'Bia'].map((name, i) => ({ id: name, name, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! })),
      },
      { rng: seededRng(1), now: 0 },
    );
    const update = { events: [], highlights: null, idleAt: null, serverNow: 0 };
    expect(problemWith('game:update', [{ ...update, state: toPublicState(state) }])).toBeNull();
    expect(problemWith('game:update', [{ ...update, state }])).toMatch(/decks/);
    expect(problemWith('game:update', [{ ...update, state: { ...toPublicState(state), phase: 'FERIAS' } }])).toMatch(/phase/);
  });
});

describe('peso das mensagens', () => {
  it('uma partida de seis pessoas cabe com folga no orçamento, do começo ao fim', () => {
    const rng = seededRng(6);
    let { state } = createGame(
      {
        id: 'x'.repeat(36),
        ruleset: rulesetWith({ auctionOnDecline: true }),
        timeLimitMs: 7_200_000,
        worthGoal: null,
        players: Array.from({ length: MAX_PLAYERS }, (_, i) => ({
          id: String(i).repeat(36),
          name: 'Apelido comprid',
          color: PLAYER_COLORS[i]!,
          pawn: PAWNS[i]!,
        })),
      },
      { rng, now: 0 },
    );
    let largest = 0;
    for (let now = 1; now <= 3_000 && state.phase !== 'GAME_OVER'; now++) {
      const { playerId, action } = chooseBotMove(state, rng);
      state = applyAction(state, playerId, action, { rng, now }).state;
      largest = Math.max(largest, JSON.stringify(state).length);
    }
    // Hoje são menos de 8 KB. O estado vai inteiro a cada jogada: o que cresce sem fim (histórico) não mora nele.
    expect(largest).toBeGreaterThan(4_000);
    expect(largest).toBeLessThan(20_000);
  });

  it('o estado viaja comprimido, e uma jogada é um aviso só', async () => {
    server = await new TestServer().start();
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [ana, bia] = [seats[0]!, seats[1]!];
    let updates = 0;
    let characters = 0;
    bia.socket.on('game:update', (update) => {
      updates += 1;
      characters += JSON.stringify(update).length;
    });
    const before = wireOf(bia).bytesRead;
    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    await ana.act({ type: 'BUY' });
    await ana.act({ type: 'END_TURN' });
    await inSync(ana, bia);
    expect(updates).toBe(3);
    expect(wireOf(bia).bytesRead - before).toBeLessThan(characters / 2.5);
  });

  it('quem não dá conta de receber é desconectado, sem segurar a mesa nem a memória', async () => {
    server = await new TestServer().start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [ana, bia] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    await ana.act({ type: 'BUY' });
    wireOf(bia).pause();
    const offer = { cash: 0, propertyIds: ['rio-vermelho'], cardIds: [] };
    const request = { cash: 5_000, propertyIds: [], cardIds: [] };
    let actions = 0;
    while (server.connectedMembers() === 2 && actions < 6_000) {
      await ana.act({ type: 'PROPOSE_TRADE', toId: bia.playerId, offer, request, acknowledgeMortgages: false });
      await ana.act({ type: 'CANCEL_TRADE', tradeId: ana.game!.trades[0]!.id });
      actions += 2;
    }
    expect(server.connectedMembers()).toBe(1);
    const back = await server.client();
    await back.resume(code, bia.token);
    await inSync(ana, back);
  });
});
