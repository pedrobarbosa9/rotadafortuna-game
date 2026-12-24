import Database from 'better-sqlite3';
import type { GameEvent, GameState, Session } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestServer, inSync, pause, settingsWith, startTable, until, type TestClient } from './harness';

const CASH = 1_500_000;
const RIO_VERMELHO = 120_000;

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer({ hostGraceMs: 60, abandonGraceMs: 80 }).start();
});
afterEach(() => server.stop());

async function duel(settings?: object): Promise<{ code: string; first: TestClient; second: TestClient }> {
  const { code, seats } = await startTable(server, ['Ana', 'Bia'], settings);
  return { code, first: seats[0]!, second: seats[1]! };
}

/** O primeiro jogador rola 3 + 4 e para no Rio Vermelho, livre. */
async function landOnRioVermelho(first: TestClient, second: TestClient): Promise<void> {
  server.dice.next(3, 4);
  await first.act({ type: 'ROLL' });
  await inSync(first, second);
}

describe('partida multiplayer', () => {
  it('cumpre compra, aluguel e sincronização entre dois jogadores', async () => {
    const { first, second } = await duel();
    expect(first.game).toEqual(second.game);

    await landOnRioVermelho(first, second);
    expect(second.game!.players[first.playerId]!.position).toBe(7);

    await first.act({ type: 'BUY' });
    await inSync(first, second);
    expect(second.game!.properties['rio-vermelho']!.ownerId).toBe(first.playerId);

    await first.act({ type: 'END_TURN' });
    await inSync(first, second);
    server.dice.next(3, 4);
    await second.act({ type: 'ROLL' });
    await inSync(first, second);

    for (const { game } of [first, second]) {
      expect(game!.players[first.playerId]!.cash).toBe(CASH - RIO_VERMELHO + 10_000);
      expect(game!.players[second.playerId]!.cash).toBe(CASH - 10_000);
    }
    const types = second.events.map((event) => event.type);
    expect(types).toEqual(expect.arrayContaining(['DICE_ROLLED', 'PLAYER_MOVED', 'PROPERTY_BOUGHT', 'TURN_STARTED']));
    expect(second.events).toEqual(first.events);
  });

  it('recusa ação fora do turno e qualquer resultado enviado pelo cliente', async () => {
    const { first, second } = await duel();
    const roll = first.command({ type: 'ROLL' });
    expect(await second.refused('game:action', second.command({ type: 'ROLL' }))).toBe('RULE');
    expect(await first.refused('game:action', { ...roll, action: { type: 'ROLL', dice: [6, 6] } })).toBe(
      'INVALID_PAYLOAD',
    );
    expect(await second.refused('game:action', { ...roll, playerId: first.playerId })).toBe('INVALID_PAYLOAD');
    expect(await second.refused('game:action', roll)).toBe('RULE');
    expect(first.game!.version).toBe(1);
  });

  it('executa uma única vez um comando reenviado', async () => {
    const { first, second } = await duel();
    await landOnRioVermelho(first, second);
    const buy = first.command({ type: 'BUY' });
    const acks = await Promise.all([first.send('game:action', buy), first.send('game:action', buy)]);
    expect(acks.every((ack) => ack.ok)).toBe(true);
    await inSync(first, second);
    expect(second.game!.players[first.playerId]!.cash).toBe(CASH - RIO_VERMELHO);
    expect(second.events.filter((event) => event.type === 'PROPERTY_BOUGHT')).toHaveLength(1);
  });

  it('um clique duplo depois de uma dupla não gasta a jogada extra', async () => {
    const { first } = await duel();
    server.dice.next(5, 5);
    const clicks = [first.command({ type: 'ROLL' }), first.command({ type: 'ROLL' })];
    const acks = await Promise.all(clicks.map((click) => first.send('game:action', click)));
    expect(acks[0]!.ok).toBe(true);
    expect(acks[1]).toMatchObject({ ok: false, error: { code: 'STALE_STEP' } });
    expect(first.me.position).toBe(10);
    expect(first.game!.phase).toBe('WAITING_FOR_ROLL');
  });

  it('negocia fora da vez', async () => {
    const { first, second } = await duel();
    await landOnRioVermelho(first, second);
    await first.act({ type: 'BUY' });
    await inSync(first, second);
    const empty = { cash: 0, propertyIds: [], cardIds: [] };
    await second.act({
      type: 'PROPOSE_TRADE',
      toId: first.playerId,
      offer: { ...empty, cash: 200_000 },
      request: { ...empty, propertyIds: ['rio-vermelho'] },
      acknowledgeMortgages: false,
    });
    await until(() => first.game!.trades.length === 1);
    await first.act({ type: 'ACCEPT_TRADE', tradeId: first.game!.trades[0]!.id, acknowledgeMortgages: false });
    await inSync(first, second);
    expect(second.game!.properties['rio-vermelho']!.ownerId).toBe(second.playerId);
    expect(second.me.cash).toBe(CASH - 200_000);
  });

  it('encerra o leilão pelo relógio do servidor', async () => {
    const { first, second } = await duel(settingsWith({ auctionOnDecline: true }));
    await landOnRioVermelho(first, second);
    await first.act({ type: 'DECLINE_PURCHASE' });
    await inSync(first, second);
    await second.act({ type: 'BID', amount: 10_000 });
    await until(() => first.game!.auction === null && first.game!.phase !== 'AUCTION', 'fim do leilão', 25_000);
    expect(first.game!.properties['rio-vermelho']!.ownerId).toBe(second.playerId);
    expect(first.game!.players[second.playerId]!.cash).toBe(CASH - 10_000);
  });

  it('nunca envia a ordem dos baralhos nem tokens', async () => {
    const { first, second } = await duel();
    const session = JSON.stringify(await second.ok('game:sync'));
    expect(session).not.toMatch(/op-edital|co-embargo/);
    expect(session).not.toContain(first.token);
    expect(session).not.toContain('tokenHash');
  });
});

describe('reconexão', () => {
  it('devolve posição, dinheiro, títulos e vez a quem volta com o token', async () => {
    const { code, first, second } = await duel();
    await landOnRioVermelho(first, second);
    await first.act({ type: 'BUY' });
    await inSync(first, second);
    const before = second.game;

    first.socket.disconnect();
    await until(() => second.notices.includes('DISCONNECTED'));
    expect(second.room!.players.find((player) => player.id === first.playerId)!.connected).toBe(false);

    const back = await server.client();
    const session: Session = await back.resume(code, first.token);
    expect(session.playerId).toBe(first.playerId);
    expect(session.game!.state).toEqual(before);
    expect(session.game!.recentEvents.length).toBeGreaterThan(0);
    await until(() => second.notices.includes('RECONNECTED'));
    await back.act({ type: 'END_TURN' });
    await inSync(back, second);
    expect(second.game!.currentPlayerId).toBe(second.playerId);
  });

  it('ninguém decide por quem caiu, e nada acontece sozinho', async () => {
    const { first, second } = await duel();
    await landOnRioVermelho(first, second);
    const { version } = second.game!;
    first.socket.disconnect();
    await until(() => second.notices.includes('DISCONNECTED'));
    expect(await second.refused('game:action', second.command({ type: 'BUY' }))).toBe('RULE');
    await pause(150);
    expect(second.game).toMatchObject({ version, phase: 'WAITING_FOR_PURCHASE_DECISION' });
  });

  it('pausa o relógio da partida enquanto quem deve jogar está fora', async () => {
    const { code, first, second } = await duel(settingsWith({ timeLimitMinutes: 20 }));
    expect(second.game!.clock!.runningSince).not.toBeNull();
    first.socket.disconnect();
    await until(() => second.game!.clock!.runningSince === null, 'relógio pausado');
    const back = await server.client();
    await back.resume(code, first.token);
    await until(() => second.game!.clock!.runningSince !== null, 'relógio retomado');
  });

  it('abrir em outra aba assume a sessão e avisa a anterior', async () => {
    const { code, first } = await duel();
    const other = await server.client();
    await other.resume(code, first.token);
    await until(() => first.notices.includes('REPLACED'));
    expect(await first.refused('game:action', first.command({ type: 'ROLL' }))).toBe('NOT_IN_ROOM');
    first.socket.disconnect();
    await pause(50);
    expect(other.room!.players.every((player) => player.connected)).toBe(true);
    await other.act({ type: 'ROLL' });
  });

  it('remove por abandono só depois do prazo, e o token deixa de valer', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    const target = { playerId: first.playerId };
    expect(await second.refused('player:remove-absent', target)).toBe('NOT_ALLOWED');
    first.socket.disconnect();
    await until(() => second.notices.includes('DISCONNECTED'));
    expect(await second.refused('player:remove-absent', target)).toBe('NOT_ALLOWED');
    await pause(100);
    await second.ok('player:remove-absent', target);
    await inSync(second, third);
    expect(third.game!.players[first.playerId]!.status).toBe('ABANDONED');
    expect(third.game!.currentPlayerId).toBe(second.playerId);
    expect(await (await server.client()).refused('room:resume', { code, token: first.token })).toBe('INVALID_TOKEN');
  });

  it('a mesa sem relógio pode escolher esperar por quem está parado; com relógio, isso não vale', async () => {
    await server.stop();
    server = await new TestServer({ idleGraceMs: 200, abandonGraceMs: 80 }).start();
    const patient = await duel(settingsWith({ skipsIdle: false }));
    const timed = await duel(settingsWith({ skipsIdle: false, timeLimitMinutes: 20 }));
    await pause(350);
    expect(await patient.second.refused('player:remove-absent', { playerId: patient.first.playerId })).toBe('NOT_ALLOWED');
    expect((await patient.second.ok<Session>('game:sync')).game!.idleAt).toBeNull();
    await timed.second.ok('player:remove-absent', { playerId: timed.first.playerId });
    // Quem caiu é outro caso: o prazo de reconexão vale em qualquer mesa.
    patient.first.socket.disconnect();
    await until(() => patient.second.notices.includes('DISCONNECTED'));
    await pause(130);
    await patient.second.ok('player:remove-absent', { playerId: patient.first.playerId });
  });

  it('quem está conectado e parado só pode ser deixado para trás depois do prazo, contado da última ação', async () => {
    await server.stop();
    server = await new TestServer({ idleGraceMs: 400 }).start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    const target = { playerId: first.playerId };
    expect(await second.refused('player:remove-absent', target)).toBe('NOT_ALLOWED');
    await pause(250);
    // Agir zera a conta, mesmo que a vez continue sendo da mesma pessoa.
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await inSync(first, second);
    const { idleAt } = second;
    expect(idleAt).toBeGreaterThan(Date.now() + 200);
    await pause(250);
    expect(await second.refused('player:remove-absent', target)).toBe('NOT_ALLOWED');
    // Quem não é esperado não pode ser removido, por mais que passe o tempo.
    await pause(300);
    expect(await second.refused('player:remove-absent', { playerId: third.playerId })).toBe('NOT_ALLOWED');
    await second.ok('player:remove-absent', target);
    await until(() => first.notices.includes('IDLE'));
    await inSync(second, third);
    expect(third.game!.players[first.playerId]!.status).toBe('ABANDONED');
    expect(third.game!.currentPlayerId).toBe(second.playerId);
    expect(await first.refused('game:action', first.command({ type: 'BUY' }))).toBe('NOT_IN_ROOM');
    expect(await first.refused('room:resume', { code, token: first.token })).toBe('INVALID_TOKEN');
    expect(server.audit()).toEqual([]);
  });

  it('voltar à sala recomeça a espera, e os outros ficam sabendo do novo prazo', async () => {
    await server.stop();
    server = await new TestServer({ idleGraceMs: 300 }).start();
    const { code, first, second } = await duel();
    await pause(320);
    const before = second.idleAt!;
    expect(before).toBeLessThanOrEqual(Date.now());
    const back = await server.client();
    await back.resume(code, first.token);
    await until(() => second.idleAt! > before, 'novo prazo de espera');
    expect(await second.refused('player:remove-absent', { playerId: first.playerId })).toBe('NOT_ALLOWED');
    expect(back.idleAt).toBeGreaterThan(Date.now());
  });

  it('sair da partida com dois jogadores dá a vitória a quem ficou', async () => {
    const { first, second } = await duel();
    await first.ok('room:leave');
    await until(() => second.room!.status === 'FINISHED');
    expect(second.game!.result).toMatchObject({ winnerId: second.playerId });
    expect(await second.refused('game:action', second.command({ type: 'ROLL' }))).toBe('RULE');
  });

  it('a nova partida volta ao lobby com quem ficou e aceita novos jogadores', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    await first.ok('room:leave');
    await second.ok('room:leave');
    await until(() => third.room!.status === 'FINISHED');
    await third.ok('room:rematch');
    expect(third.room).toMatchObject({ status: 'LOBBY', hostId: third.playerId });
    const duda = await server.client();
    await duda.join(code, 'Duda');
    await third.ok('game:start');
    await until(() => duda.game !== null);
    expect(duda.game!.order).toHaveLength(2);
  });
});

describe('prazo da decisão, no modo com tempo', () => {
  const timed = settingsWith({ timeLimitMinutes: 20 });

  /** Religa o servidor com a partida gravada de outro jeito, e todos voltam. */
  async function rewritten(seats: TestClient[], code: string, change: (saved: GameState) => void): Promise<TestClient[]> {
    await server.close();
    const saved = server.savedGame();
    change(saved);
    server.rewriteGame(JSON.stringify(saved));
    await server.start();
    const back: TestClient[] = [];
    for (const { token } of seats) {
      const client = await server.client();
      await client.resume(code, token);
      back.push(client);
    }
    return back;
  }

  /** Religa o servidor com pouco tempo sobrando para quem decide. */
  const almostOut = (seats: TestClient[], code: string, ms: number): Promise<TestClient[]> =>
    rewritten(seats, code, (saved) => void (saved.turnTimer = { remainingMs: ms, runningSince: null }));

  it('o jogo conclui o turno de quem não decide, e a espera soma até a mesa poder seguir', async () => {
    await server.stop();
    server = await new TestServer({ idleGraceMs: 250 }).start();
    const { code, first, second } = await duel(timed);
    expect(first.game!.turnTimer).toMatchObject({ remainingMs: 90_000 });
    const [ana, bia] = await almostOut([first, second], code, 150);
    server.dice.next(3, 4);
    await until(() => bia!.game!.currentPlayerId === bia!.playerId, 'vez de quem estava esperando');
    expect(bia!.events.map(({ type }) => type)).toContain('TURN_TIMED_OUT');
    expect(bia!.game!.properties['rio-vermelho']!.ownerId).toBeNull();
    expect(bia!.game!.turnTimer!.remainingMs).toBe(90_000);
    // Um clique que já estava a caminho não vale para o turno seguinte.
    expect(await ana!.refused('game:action', { ...ana!.command({ type: 'ROLL' }), expectedStep: 0 })).toBe('STALE_STEP');

    server.dice.next(4, 6);
    await bia!.act({ type: 'ROLL' });
    await bia!.act({ type: 'END_TURN' });
    await inSync(ana!, bia!);
    // Os 150 ms do turno perdido já contam: faltam só os outros 100.
    expect(bia!.idleAt! - Date.now()).toBeLessThan(130);
    await pause(130);
    await bia!.ok('player:remove-absent', { playerId: ana!.playerId });
    expect(server.audit()).toEqual([]);
  });

  it('o tempo da partida acaba com três pessoas devendo a mesma carta: uma hipoteca e duas vão à falência', async () => {
    const cash = 140_000;
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio', 'Duda'], timed);
    let table = await rewritten(seats, code, (saved) => {
      // Antes da Barra (140 mil), da Malha Fina (120 mil) duas vezes e da carta.
      saved.order.forEach((id, i) => Object.assign(saved.players[id]!, { cash, position: [6, 35, 35, 15][i] }));
      saved.bank.cash += 4 * (saved.ruleset.economy.startingCash - cash);
      const { draw } = saved.decks.OPORTUNIDADE;
      draw.unshift(...draw.splice(draw.indexOf('op-bolao'), 1));
      server.rewriteStartingCash(cash);
    });
    for (const [i, player] of table.entries()) {
      server.dice.next(1, 2);
      await player.act({ type: 'ROLL' });
      if (i === 0) await player.act({ type: 'BUY' });
      if (i < 3) await player.act({ type: 'END_TURN' });
      await inSync(...table);
    }
    const [buyer, taxed, taxedToo, lucky] = table.map(({ playerId }) => playerId);
    expect(table[0]!.game!.debts.map(({ debtorId }) => debtorId)).toEqual([buyer, taxed, taxedToo]);

    const before = server.savedEvents().length;
    table = await rewritten(table, code, (saved) => void (saved.clock = { remainingMs: 200, runningSince: null }));
    await until(() => table.every((client) => client.game!.phase === 'GAME_OVER'), 'fim do tempo');
    const ending = server.savedEvents().slice(before);
    expect(ending.map(({ type }) => type).filter((type) => type !== 'MONEY' && type !== 'DEBT_PENDING')).toEqual([
      'MORTGAGED',
      'PLAYER_ELIMINATED',
      'PLAYER_ELIMINATED',
      'GAME_OVER',
    ]);
    const { players, debts, result } = server.savedGame();
    expect(debts).toEqual([]);
    expect(result).toMatchObject({ winnerId: lucky, reason: 'TIME_UP' });
    expect(result!.standings.map(({ playerId }) => playerId)).toEqual([lucky, buyer, taxedToo, taxed]);
    expect(players[lucky!]!.cash).toBe(cash + 30_000 + 2 * (cash - 120_000));
    expect(players[buyer!]!.cash).toBe(140_000 / 2 - 30_000);
    expect(server.audit()).toEqual([]);
  });

  it('não corre enquanto quem decide está fora', async () => {
    const { first, second } = await duel(timed);
    first.socket.disconnect();
    await until(() => second.game!.turnTimer!.runningSince === null, 'prazo pausado');
    expect(second.game!.clock!.runningSince).toBeNull();
  });

  it('partida gravada antes de existir o prazo ganha um quando a mesa volta', async () => {
    const { code, first, second } = await duel(timed);
    await server.close();
    const { turnTimer: _none, ...old } = JSON.parse(server.savedJson());
    delete old.ruleset.economy.decisionMs;
    server.rewriteGame(JSON.stringify(old));
    await server.start();
    const [ana, bia] = [await server.client(), await server.client()];
    await ana.resume(code, first.token);
    await bia.resume(code, second.token);
    await until(() => ana.game!.turnTimer !== null && ana.game!.turnTimer.runningSince !== null, 'prazo da decisão');
    expect(ana.game!.turnTimer!.remainingMs).toBe(90_000);
  });
});

describe('persistência', () => {
  it('retoma a partida depois de reiniciar o servidor', async () => {
    const { code, first, second } = await duel();
    await landOnRioVermelho(first, second);
    const buy = first.command({ type: 'BUY' });
    await first.ok('game:action', buy);
    await inSync(first, second);
    const before = second.game;

    await server.restart();

    const [ana, bia] = [await server.client(), await server.client()];
    await ana.resume(code, first.token);
    await bia.resume(code, second.token);
    expect(bia.game).toEqual(before);

    // O comando executado antes da queda continua valendo uma vez só.
    await ana.ok('game:action', buy);
    expect(ana.me.cash).toBe(CASH - RIO_VERMELHO);
    await ana.act({ type: 'END_TURN' });
    await inSync(ana, bia);
    expect(bia.game!.currentPlayerId).toBe(bia.playerId);
  });

  it('guarda o histórico completo para consulta', async () => {
    const { first, second } = await duel();
    await landOnRioVermelho(first, second);
    const history = await first.ok<GameEvent[]>('game:history', { beforeSeq: 4 });
    expect(history.map((event) => event.seq)).toEqual([1, 2, 3]);
    expect(history[0]!.type).toBe('GAME_STARTED');
  });

  it('não guarda tokens em texto puro', async () => {
    const ana = await server.client();
    await ana.create('Ana');
    const db = new Database(server.databaseFile, { readonly: true });
    const rows = JSON.stringify(db.prepare('SELECT * FROM RoomPlayer').all());
    db.close();
    expect(rows).toContain('Ana');
    expect(rows).not.toContain(ana.token);
  });
});
