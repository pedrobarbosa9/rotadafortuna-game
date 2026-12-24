import type { Session } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startServer } from '../src/app';
import { loadConfig } from '../src/config';
import { TestServer, inSync, pause, settingsWith, startTable, until, type TestClient } from './harness';

const CASH = 1_500_000;
let server: TestServer;
beforeEach(async () => {
  server = await new TestServer({ hostGraceMs: 60, abandonGraceMs: 80 }).start();
  // As falhas são provocadas; o registro delas no console só atrapalharia a leitura.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

const AUCTION = settingsWith({ auctionOnDecline: true });

describe('falha ao gravar', () => {
  it('de uma entrada não deixa um participante que só existe na memória', async () => {
    const [ana, bia] = [await server.client(), await server.client()];
    const code = await ana.create('Ana');
    server.database.failNext('saveRoom');
    expect(await bia.refused('room:join', { code, name: 'Bia' })).toBe('INTERNAL');
    expect((await ana.ok<Session>('game:sync')).room.players).toHaveLength(1);
    await bia.join(code, 'Bia');
    expect((await ana.ok<Session>('game:sync')).room.players).toHaveLength(2);
  });

  it('de uma troca de peça ou de regras devolve o que valia antes', async () => {
    const ana = await server.client();
    await ana.create('Ana');
    const before = (await ana.ok<Session>('game:sync')).room;
    server.database.failNext('saveRoom');
    expect(await ana.refused('player:update', { name: 'Outra', pawn: 'tucano' })).toBe('INTERNAL');
    server.database.failNext('saveRoom');
    expect(await ana.refused('room:settings', AUCTION)).toBe('INTERNAL');
    const { players, settings } = (await ana.ok<Session>('game:sync')).room;
    expect({ players, settings }).toEqual({ players: before.players, settings: before.settings });
  });

  it('de uma compra não debita nem entrega nada, e tentar de novo funciona', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    server.database.failNext('saveTransition');
    expect(await first.refused('game:action', first.command({ type: 'BUY' }))).toBe('INTERNAL');
    const { game } = await first.ok<Session>('game:sync');
    expect(game!.state.players[first.playerId]!.cash).toBe(CASH);
    expect(game!.state.properties['rio-vermelho']!.ownerId).toBeNull();
    await first.act({ type: 'BUY' });
    await inSync(first, second);
    expect(second.game!.players[first.playerId]!.cash).toBe(CASH - 120_000);
  });

  it('ao retomar não deixa a pessoa presa do lado de fora', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], { ...AUCTION, timeLimitMinutes: 20 });
    const [first, second] = [seats[0]!, seats[1]!];
    first.socket.disconnect();
    await until(() => second.notices.includes('DISCONNECTED'));
    await pause(30);
    server.database.failNext('saveTransition');
    const back = await server.client();
    await back.resume(code, first.token);
    await back.act({ type: 'ROLL' });
    await inSync(back, second);
  });

  it('no fim do prazo do leilão não congela a partida', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], AUCTION);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'DECLINE_PURCHASE' });
    await inSync(first, second);
    await second.act({ type: 'BID', amount: 10_000 });
    server.database.failNext('saveTransition');
    await until(() => first.game!.auction === null, 'fim do leilão apesar da falha', 28_000);
    expect(first.game!.properties['rio-vermelho']!.ownerId).toBe(second.playerId);
  }, 35_000);
});

describe('falha ao gravar uma mudança de presença se conserta sem ninguém jogar', () => {
  const TIMED = { ...AUCTION, timeLimitMinutes: 20 };
  const isRunning = (client: TestClient): boolean => client.game!.clock!.runningSince !== null;

  it('na volta de quem tem a vez, o relógio volta a correr, e uma queda longa é registrada uma vez só', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
    const [first, second] = [seats[0]!, seats[1]!];
    first.socket.disconnect();
    await until(() => !isRunning(second), 'o relógio parar');
    vi.mocked(console.error).mockClear();
    for (let i = 0; i < 3; i++) server.database.failNext('saveTransition');
    const back = await server.client();
    await back.resume(code, first.token);
    await until(() => isRunning(back) && isRunning(second), 'o relógio voltar', 8_000);
    expect(back.game!.turnTimer!.runningSince).not.toBeNull();
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  }, 12_000);

  it('na queda de quem tem a vez, o relógio para, e ninguém joga por essa pessoa', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], TIMED);
    const [first, second] = [seats[0]!, seats[1]!];
    server.database.failNext('saveTransition');
    first.socket.disconnect();
    await until(() => !isRunning(second), 'o relógio parar', 5_000);
    expect(second.game).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: first.playerId });
  });

  it('na queda do anfitrião, o cargo passa a quem ficou', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const isHost = (client: TestClient): boolean => client.room!.hostId === client.playerId;
    const [host, guest] = [seats.find(isHost)!, seats.find((client) => !isHost(client))!];
    server.database.failNext('saveRoom');
    host.socket.disconnect();
    await until(() => isHost(guest), 'o cargo passar', 2_000);
  });
});

describe('gravou, mas a confirmação se perdeu', () => {
  it('a compra vale uma vez só e a partida segue', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await inSync(first, second);
    const buy = first.command({ type: 'BUY' });
    server.database.loseNextReply('saveTransition');
    await first.send('game:action', buy);
    // É o que o navegador faz ao não receber confirmação: reenvia o mesmo comando.
    await first.ok('game:action', buy);
    await until(() => second.game!.properties['rio-vermelho']!.ownerId === first.playerId, 'compra visível');
    expect(second.game!.players[first.playerId]!.cash).toBe(CASH - 120_000);
    await inSync(first, second);
    await first.act({ type: 'END_TURN' });
    await inSync(first, second);
    expect(second.game!.currentPlayerId).toBe(second.playerId);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });
});

describe('conexão cai durante a jogada', () => {
  it('na compra: ou aconteceu inteira ou não aconteceu, e reenviar completa', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await inSync(first, second);
    const buy = first.command({ type: 'BUY' });
    first.socket.emit('game:action', buy as never, () => undefined);
    first.socket.disconnect();
    const back = await server.client();
    await back.resume(code, first.token);
    const { cash } = back.me;
    const owner = back.game!.properties['rio-vermelho']!.ownerId;
    expect([cash, owner]).toEqual(owner ? [CASH - 120_000, first.playerId] : [CASH, null]);
    await back.ok('game:action', buy);
    await inSync(back, second);
    expect(back.me.cash).toBe(CASH - 120_000);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });

  it('na negociação: quem aceitou e caiu não perde nem duplica bens', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    const nothing = { cash: 0, propertyIds: [], cardIds: [] };
    await first.act({
      type: 'PROPOSE_TRADE',
      toId: second.playerId,
      offer: { ...nothing, propertyIds: ['rio-vermelho'] },
      request: { ...nothing, cash: 250_000 },
      acknowledgeMortgages: false,
    });
    await inSync(first, second);
    const accept = second.command({
      type: 'ACCEPT_TRADE',
      tradeId: second.game!.trades[0]!.id,
      acknowledgeMortgages: false,
    });
    second.socket.emit('game:action', accept as never, () => undefined);
    second.socket.disconnect();
    const back = await server.client();
    await back.resume(code, second.token);
    await back.ok('game:action', accept);
    await inSync(first, back);
    expect(back.me.cash).toBe(CASH - 250_000);
    expect(back.game!.players[first.playerId]!.cash).toBe(CASH - 120_000 + 250_000);
    expect(back.game!.properties['rio-vermelho']!.ownerId).toBe(second.playerId);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });
});

describe('reinício do servidor', () => {
  it('no meio de um leilão preserva lances e o tempo restante', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], AUCTION);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'DECLINE_PURCHASE' });
    await inSync(first, second);
    await second.act({ type: 'BID', amount: 70_000 });

    await server.restart();

    const [ana, bia] = [await server.client(), await server.client()];
    await ana.resume(code, first.token);
    await bia.resume(code, second.token);
    await inSync(ana, bia);
    expect(ana.game!.auction).toMatchObject({ highestBid: { playerId: second.playerId, amount: 70_000 } });
    await ana.act({ type: 'PASS_BID' });
    await inSync(ana, bia);
    expect(bia.me.cash).toBe(CASH - 70_000);
    expect(bia.game!.properties['rio-vermelho']!.ownerId).toBe(second.playerId);
  });

  it('no meio de uma negociação mantém a proposta aberta', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    const nothing = { cash: 0, propertyIds: [], cardIds: [] };
    await first.act({
      type: 'PROPOSE_TRADE',
      toId: second.playerId,
      offer: { ...nothing, propertyIds: ['rio-vermelho'] },
      request: { ...nothing, cash: 250_000 },
      acknowledgeMortgages: false,
    });
    await server.restart();
    const bia = await server.client();
    await bia.resume(code, second.token);
    await bia.act({ type: 'ACCEPT_TRADE', tradeId: bia.game!.trades[0]!.id, acknowledgeMortgages: false });
    expect(bia.me.cash).toBe(CASH - 250_000);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });
});

describe('duas instâncias por engano no mesmo banco', () => {
  it('não duplicam dinheiro: a atrasada é recusada, se atualiza e segue', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await inSync(first, second);

    const config = loadConfig({ PORT: '0', RATE_LIMIT_FACTOR: '100' });
    const other = await startServer({ ...config, databaseFile: server.databaseFile });
    try {
      // Ana tem uma tela em cada instância, as duas vendo a mesma oferta de compra.
      const twin = await server.client({}, other.port);
      await twin.resume(code, first.token);
      await first.act({ type: 'BUY' });
      expect(await twin.refused('game:action', twin.command({ type: 'BUY' }))).toBe('INTERNAL');
      await until(() => twin.me.cash === CASH - 120_000, 'a instância atrasada adotar o estado gravado');
      expect(twin.game!.properties['rio-vermelho']!.ownerId).toBe(first.playerId);
      expect(server.audit()).toEqual([]);
      expect(server.replayProblems()).toEqual([]);
    } finally {
      await other.close();
    }
  });
});

describe('proposta de encerrar', () => {
  it('atravessa o reinício, espera quem caiu, e o fim fica gravado uma vez só', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const tokens = seats.map(({ token }) => token);
    const agree = (client: TestClient): object =>
      client.command({ type: 'ANSWER_END', proposalId: client.game!.ending!.id, agrees: true });
    await seats[0]!.act({ type: 'PROPOSE_END' });
    await inSync(...seats);
    await seats[1]!.ok('game:action', agree(seats[1]!));

    await server.restart();
    const [first, third] = [await server.client(), await server.client()];
    await first.resume(code, tokens[0]!);
    expect(first.game!.ending!.votes).toEqual([seats[0]!.playerId, seats[1]!.playerId]);
    // Quem caiu não concordou: a mesa não encerra por ela.
    await pause(150);
    expect(first.game!.phase).not.toBe('GAME_OVER');

    await third.resume(code, tokens[2]!);
    server.database.loseNextReply('saveTransition');
    const command = agree(third);
    await Promise.all([third.ok('game:action', command), third.ok('game:action', command)]);
    await until(() => first.game!.phase === 'GAME_OVER', 'o fim por acordo');
    expect(first.game!.result!.reason).toBe('AGREEMENT');
    expect(server.savedEvents().filter(({ type }) => type === 'GAME_OVER')).toHaveLength(1);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
    // Depois do fim, ninguém mais vota nem propõe.
    expect(await first.refused('game:action', first.command({ type: 'PROPOSE_END' }))).toBe('RULE');
  });

  it('quem está fora da partida não vota: nem quem assiste, nem quem saiu', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio'], settingsWith({ allowsSpectators: true }));
    const [ana, bia, caio] = seats as [TestClient, TestClient, TestClient];
    await ana.act({ type: 'PROPOSE_END' });
    await inSync(...seats);
    const { ending, id: gameId } = ana.game!;
    const answer = { gameId, requestId: crypto.randomUUID(), action: { type: 'ANSWER_END', proposalId: ending!.id, agrees: false } };
    const spectator = await server.client();
    await spectator.ok('room:spectate', { code });
    expect(await spectator.refused('game:action', answer)).toBe('NOT_IN_ROOM');
    await caio.ok('room:leave');
    expect(await caio.refused('game:action', answer)).toBe('NOT_IN_ROOM');
    await until(() => bia.game!.players[caio.playerId]!.status !== 'ACTIVE', 'a saída aparecer');
    expect(bia.game!.ending).toEqual(ending);
    // O voto de outra pessoa não se manda: a identidade é a da conexão, e um campo a mais é recusado.
    const forged = { ...answer, action: { ...answer.action, playerId: bia.playerId } };
    expect(await ana.refused('game:action', forged)).toBe('INVALID_PAYLOAD');
  });
});
