import type { Session } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestServer, inSync, pause, settingsWith, startTable, turns, until, type TestClient } from './harness';

const CASH = 1_500_000;
/** Pontos de interrupção: do pedido recém-chegado até depois de a gravação terminar. */
const MOMENTS = [1, 2, 3, 4, 5, 6, 8, 10, 13, 17, 22, 30, 45];

let server: TestServer;
afterEach(() => server.stop());

// Com o banco local as operações terminam sem interrupção; com um banco pela rede, não.
// As garantias precisam valer nos dois casos.
describe.each([
  ['banco local', 0],
  ['banco com demora', 8],
])('%s', (_name, latency) => {
  beforeEach(async () => {
    server = await new TestServer({ hostGraceMs: 60, abandonGraceMs: 80 }).start();
    server.database.latency = latency;
  });

  /** O que o servidor considera verdade agora, perguntado por quem está conectado. */
  async function officialRoom(client: TestClient): Promise<Session['room']> {
    return (await client.ok<Session>('game:sync')).room;
  }

  describe('quedas no meio de uma operação', () => {
    it('quem cai enquanto entra não fica como conectado para sempre', async () => {
      const ana = await server.client();
      const code = await ana.create('Ana');
      const ghosts: string[] = [];
      for (const moment of MOMENTS) {
        const ghost = await server.client();
        ghost.socket.emit('room:join', { code, name: 'Visita' }, () => undefined);
        await turns(moment);
        ghost.socket.disconnect();
        await pause(60);
        const visitor = (await officialRoom(ana)).players.find((player) => player.name === 'Visita');
        if (visitor?.connected) ghosts.push(`após ${moment} voltas`);
        // Libera a vaga para a próxima tentativa; com um fantasma, nem o anfitrião conseguiria.
        if (visitor) await ana.send('player:remove-absent', { playerId: visitor.id });
        if (visitor?.connected) break;
      }
      expect(ghosts).toEqual([]);
    });

    it('quem cai enquanto retoma a partida volta a constar como ausente', async () => {
      // Com limite de tempo, retomar também grava: o relógio volta a correr.
      const { code, seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ timeLimitMinutes: 20 }));
      const [first, second] = [seats[0]!, seats[1]!];
      first.socket.disconnect();
      await until(() => second.notices.includes('DISCONNECTED'));
      const ghosts: string[] = [];
      for (const moment of MOMENTS) {
        const flaky = await server.client();
        flaky.socket.emit('room:resume', { code, token: first.token }, () => undefined);
        await turns(moment);
        flaky.socket.disconnect();
        await pause(60);
        const view = (await officialRoom(second)).players.find((player) => player.id === first.playerId)!;
        if (view.connected || view.removableAt === null) ghosts.push(`após ${moment} voltas`);
      }
      expect(ghosts).toEqual([]);
    });

    it('quem cai enquanto cria a sala não deixa uma sala presa', async () => {
      for (const moment of MOMENTS) {
        const client = await server.client();
        client.socket.emit('room:create', { name: 'Ana' }, () => undefined);
        await turns(moment);
        client.socket.disconnect();
      }
      await pause(200);
      expect(server.connectedMembers()).toBe(0);
    });
  });

  describe('uma conexão pedindo dois lugares de uma vez', () => {
    /** Cada conexão ocupa um lugar só; quando ela cai, nenhum continua como conectado. */
    async function expectOneSeat(client: TestClient): Promise<void> {
      await until(() => server.connectedMembers() === 1, 'um lugar só');
      client.socket.disconnect();
      await until(() => server.connectedMembers() === 0, 'nenhum lugar depois da queda');
    }

    it('duas salas criadas juntas: só a última fica ocupada', async () => {
      const ana = await server.client();
      const acks = await Promise.all([ana.send('room:create', { name: 'Ana' }), ana.send('room:create', { name: 'Ana' })]);
      expect(acks.every((ack) => ack.ok)).toBe(true);
      await expectOneSeat(ana);
    });

    it('duas entradas juntas, na mesma sala e em salas diferentes', async () => {
      const [ana, bia] = [await server.client(), await server.client()];
      const [first, second] = [await ana.create('Ana'), await bia.create('Bia')];
      for (const codes of [[first, first], [first, second]]) {
        const visitor = await server.client();
        await Promise.all(codes.map((code, i) => visitor.send('room:join', { code, name: `Visita ${i}` })));
        await until(() => server.connectedMembers() === 3, `um lugar só em ${codes.join(' e ')}`);
        visitor.socket.disconnect();
        await until(() => server.connectedMembers() === 2, 'nenhum lugar depois da queda');
      }
    });

    it('entrar em uma sala e assistir a outra: vale um dos dois', async () => {
      const [ana, bia] = [await server.client(), await server.client()];
      const [first, second] = [await ana.create('Ana'), await bia.create('Bia', { settings: settingsWith({ allowsSpectators: true }) })];
      for (const watchesFirst of [true, false]) {
        const visitor = await server.client();
        const asks = [
          () => visitor.send('room:spectate', { code: second }),
          () => visitor.send('room:join', { code: first, name: `Visita ${watchesFirst ? 1 : 2}` }),
        ];
        await Promise.all((watchesFirst ? asks : asks.reverse()).map((ask) => ask()));
        const places = (): number => server.connectedMembers() + bia.room!.spectators;
        await until(() => places() === 3, 'um lugar só');
        await pause(30);
        expect(places()).toBe(3);
        visitor.socket.disconnect();
        await until(() => places() === 2, 'nenhum lugar depois da queda');
      }
    });
  });

  describe('entradas e saídas simultâneas', () => {
    it('a última pessoa sai no instante em que outra entra: quem entrou tem uma sala de verdade', async () => {
      server.database.delay('deleteRoom', latency * 3);
      for (const moment of MOMENTS) {
        const ana = await server.client();
        const bia = await server.client();
        const code = await ana.create('Ana');
        const [, joined] = await Promise.all([
          ana.send('room:leave'),
          turns(moment - 1).then(() => bia.send('room:join', { code, name: 'Bia' })),
        ]);
        if (!joined.ok) {
          expect(joined.error.code).toBe('ROOM_NOT_FOUND');
          continue;
        }
        const room = await officialRoom(bia);
        expect(room.players.map((player) => player.name)).toEqual(['Bia']);
        expect(room.hostId).toBe((joined.data as Session).playerId);
        // A sala existe também no banco: sobrevive a um reinício.
        expect(server.roomIsSaved(code)).toBe(true);
      }
    });

    it('dez pessoas disputando cinco vagas: entram exatamente cinco, sem repetir cor ou peão', async () => {
      const ana = await server.client();
      const code = await ana.create('Ana');
      const visitors = await Promise.all(Array.from({ length: 10 }, () => server.client()));
      const acks = await Promise.all(
        visitors.map((client, i) => client.send('room:join', { code, name: `Visita ${i}` })),
      );
      expect(acks.filter((ack) => ack.ok)).toHaveLength(5);
      for (const ack of acks) if (!ack.ok) expect(ack.error.code).toBe('ROOM_FULL');
      const { players } = await officialRoom(ana);
      expect(players).toHaveLength(6);
      expect(new Set(players.map((player) => player.color)).size).toBe(6);
      expect(new Set(players.map((player) => player.pawn)).size).toBe(6);
    });

    it('uma entrada recusada em outra sala não custa o lugar que a pessoa já tinha', async () => {
      const [ana, bia, caio] = [await server.client(), await server.client(), await server.client()];
      await ana.create('Ana');
      const full = await bia.create('Bia');
      await bia.ok('room:settings', settingsWith({ maxPlayers: 2 }));
      await caio.join(full, 'Caio');
      expect(await ana.refused('room:join', { code: full, name: 'Ana' })).toBe('ROOM_FULL');
      const room = await officialRoom(ana);
      expect(room.players).toMatchObject([{ name: 'Ana', connected: true }]);
    });

    it('dois pedidos com o mesmo apelido: só um entra', async () => {
      const ana = await server.client();
      const code = await ana.create('Ana');
      const [a, b] = [await server.client(), await server.client()];
      const acks = await Promise.all([a, b].map((client) => client.send('room:join', { code, name: 'Bia' })));
      expect(acks.filter((ack) => ack.ok)).toHaveLength(1);
    });

    it('iniciar a partida enquanto alguém entra nunca deixa a pessoa no meio do caminho', async () => {
      for (const moment of MOMENTS) {
        const [ana, bia, caio] = [await server.client(), await server.client(), await server.client()];
        const code = await ana.create('Ana');
        await bia.join(code, 'Bia');
        const [started, joined] = await Promise.all([
          ana.send('game:start'),
          turns(moment - 1).then(() => caio.send<Session>('room:join', { code, name: 'Caio' })),
        ]);
        expect(started.ok).toBe(true);
        const session = await ana.ok<Session>('game:sync');
        const names = Object.values(session.game!.state.players).map((player) => player.name);
        expect(session.room.players.map((player) => player.name).sort()).toEqual(names.sort());
        if (!joined.ok) expect(joined.error.code).toBe('ROOM_STARTED');
        else expect(names).toContain('Caio');
      }
    });

    it('a resposta de quem retoma nunca é mais velha que o último aviso da sala', async () => {
      const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
      const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
      let returning = first;
      let flaky = second;
      for (const moment of MOMENTS) {
        returning.socket.disconnect();
        const next = await server.client();
        await Promise.all([
          next.resume(code, first.token),
          turns(moment - 1).then(() => flaky.socket.disconnect()),
        ]);
        await pause(40);
        const believed = next.room!.players.map((player) => player.connected);
        const official = (await officialRoom(third)).players.map((player) => player.connected);
        expect(believed, `queda após ${moment} voltas`).toEqual(official);
        returning = next;
        flaky = await server.client();
        await flaky.resume(code, second.token);
      }
    });
  });

  describe('ações simultâneas na partida', () => {
    it('seis pessoas clicam em tudo ao mesmo tempo: só a jogada válida acontece, uma vez', async () => {
      const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi']);
      server.dice.next(3, 4);
      const acks = await Promise.all(
        seats.flatMap((client) => [
          client.send('game:action', client.command({ type: 'ROLL' })),
          client.send('game:action', client.command({ type: 'ROLL' })),
          client.send('game:action', client.command({ type: 'BUY' })),
          client.send('game:action', client.command({ type: 'END_TURN' })),
        ]),
      );
      expect(acks.filter((ack) => ack.ok)).toHaveLength(1);
      await inSync(...seats);
      const [first] = seats;
      expect(first!.game!.players[first!.playerId]!.position).toBe(7);
      expect(Object.values(first!.game!.players).every((player) => player.cash === CASH)).toBe(true);
      for (const client of seats) expect(client.game).toEqual(first!.game);
    });

    const side = (part: object) => ({ cash: 0, propertyIds: [], cardIds: [], ...part });

    /** O primeiro da mesa compra o Rio Vermelho e todos ficam em sincronia. */
    async function buyRioVermelho(seats: TestClient[]): Promise<void> {
      server.dice.next(3, 4);
      await seats[0]!.act({ type: 'ROLL' });
      await seats[0]!.act({ type: 'BUY' });
      await inSync(...seats);
    }

    it('a mesma propriedade oferecida a dois: só um aceite vale', async () => {
      const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
      const [seller, b, c] = [seats[0]!, seats[1]!, seats[2]!];
      await buyRioVermelho(seats);
      for (const buyer of [b, c]) {
        await seller.act({
          type: 'PROPOSE_TRADE',
          toId: buyer.playerId,
          offer: side({ propertyIds: ['rio-vermelho'] }),
          request: side({ cash: 300_000 }),
          acknowledgeMortgages: false,
        });
      }
      await inSync(...seats);
      const acks = await Promise.all(
        [b, c].map((buyer) =>
          buyer.send(
            'game:action',
            buyer.command({
              type: 'ACCEPT_TRADE',
              tradeId: buyer.game!.trades.find((trade) => trade.toId === buyer.playerId)!.id,
              acknowledgeMortgages: false,
            }),
          ),
        ),
      );
      expect(acks.filter((ack) => ack.ok)).toHaveLength(1);
      await inSync(...seats);
      const cash = seats.map((client) => seller.game!.players[client.playerId]!.cash);
      expect(cash[0]).toBe(CASH - 120_000 + 300_000);
      expect(cash.slice(1).sort()).toEqual([CASH - 300_000, CASH]);
    });

    it('o mesmo dinheiro prometido a dois vendedores: só o primeiro aceite é pago', async () => {
      const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
      const [a, b, c] = [seats[0]!, seats[1]!, seats[2]!];
      await buyRioVermelho(seats);
      await a.act({ type: 'END_TURN' });
      await inSync(...seats);
      server.dice.next(6, 3);
      await b.act({ type: 'ROLL' });
      await b.act({ type: 'BUY' });
      await inSync(...seats);
      for (const [seller, propertyId] of [
        [a, 'rio-vermelho'],
        [b, 'barra'],
      ] as const) {
        await c.act({
          type: 'PROPOSE_TRADE',
          toId: seller.playerId,
          offer: side({ cash: 1_000_000 }),
          request: side({ propertyIds: [propertyId] }),
          acknowledgeMortgages: false,
        });
      }
      await inSync(...seats);
      const acks = await Promise.all(
        [a, b].map((seller) =>
          seller.send(
            'game:action',
            seller.command({
              type: 'ACCEPT_TRADE',
              tradeId: seller.game!.trades.find((trade) => trade.toId === seller.playerId)!.id,
              acknowledgeMortgages: false,
            }),
          ),
        ),
      );
      expect(acks.filter((ack) => ack.ok)).toHaveLength(1);
      await inSync(...seats);
      expect(a.game!.players[c.playerId]!.cash).toBe(CASH - 1_000_000);
    });

    it('aceitar e cancelar a mesma proposta ao mesmo tempo tem um único desfecho', async () => {
      const { seats } = await startTable(server, ['Ana', 'Bia']);
      const [a, b] = [seats[0]!, seats[1]!];
      await buyRioVermelho(seats);
      for (let round = 0; round < 6; round++) {
        const [seller, buyer] = a.game!.properties['rio-vermelho']!.ownerId === a.playerId ? [a, b] : [b, a];
        await seller!.act({
          type: 'PROPOSE_TRADE',
          toId: buyer!.playerId,
          offer: side({ propertyIds: ['rio-vermelho'] }),
          request: side({ cash: 10_000 }),
          acknowledgeMortgages: false,
        });
        await inSync(...seats);
        const tradeId = a.game!.trades[0]!.id;
        const acks = await Promise.all([
          buyer!.send('game:action', buyer!.command({ type: 'ACCEPT_TRADE', tradeId, acknowledgeMortgages: false })),
          seller!.send('game:action', seller!.command({ type: 'CANCEL_TRADE', tradeId })),
        ]);
        expect(acks.filter((ack) => ack.ok)).toHaveLength(1);
        await inSync(...seats);
        expect(a.game!.trades).toEqual([]);
      }
    });
  });
});
