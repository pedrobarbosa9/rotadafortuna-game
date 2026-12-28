import type { ClientToServerEvents, GameAction, Session } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestServer, inSync, pause, settingsWith, startTable, until, type TestClient } from './harness';

/** Um participante que fala direto com o socket, sem a interface, tentando levar vantagem. */

const CASH = 1_500_000;
let server: TestServer;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  server = await new TestServer().start();
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
});

const nothing = { cash: 0, propertyIds: [] as string[], cardIds: [] as string[] };

/** Uma de cada ação existente, com argumentos plausíveis. */
function everyAction(target: string): GameAction[] {
  return [
    { type: 'ROLL' },
    { type: 'PAY_BAIL' },
    { type: 'USE_JAIL_PASS' },
    { type: 'BUY' },
    { type: 'DECLINE_PURCHASE' },
    { type: 'END_TURN' },
    { type: 'BUILD', propertyId: 'rio-vermelho' },
    { type: 'SELL_BUILDING', propertyId: 'rio-vermelho' },
    { type: 'LIQUIDATE_GROUP', groupId: 'salvador' },
    { type: 'MORTGAGE', propertyId: 'rio-vermelho' },
    { type: 'REDEEM', propertyId: 'rio-vermelho' },
    { type: 'PAY_DEBT' },
    { type: 'RAISE_AND_PAY' },
    { type: 'DECLARE_BANKRUPTCY' },
    {
      type: 'PROPOSE_TRADE',
      toId: target,
      offer: { ...nothing, propertyIds: ['rio-vermelho'] },
      request: { ...nothing, cash: 1 },
      acknowledgeMortgages: true,
    },
    { type: 'ACCEPT_TRADE', tradeId: 't1', acknowledgeMortgages: true },
    { type: 'DECLINE_TRADE', tradeId: 't1' },
    { type: 'CANCEL_TRADE', tradeId: 't1' },
    { type: 'SET_FOR_SALE', propertyId: 'rio-vermelho', isOn: true },
  ];
}

/** Nada que este cliente mande pode mudar o estado oficial. */
async function expectPowerless(attacker: TestClient, witness: TestClient): Promise<void> {
  const before = (await witness.ok<Session>('game:sync')).game!.state;
  for (const action of everyAction(witness.playerId)) {
    const code = await attacker.refused('game:action', attacker.command(action));
    expect(code, `${action.type} em ${before.phase}`).not.toBe('ACEITO');
    expect(code, `${action.type} em ${before.phase}`).not.toBe('INTERNAL');
  }
  expect((await witness.ok<Session>('game:sync')).game!.state).toEqual(before);
}

describe('ações fora da vez e da fase', () => {
  it('quem não está na vez não consegue nada, em nenhuma fase do turno', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [current, other, third] = [seats[0]!, seats[1]!, seats[2]!];
    await expectPowerless(other, current);
    server.dice.next(3, 4);
    await current.act({ type: 'ROLL' });
    await inSync(...seats);
    expect(current.game!.phase).toBe('WAITING_FOR_PURCHASE_DECISION');
    await expectPowerless(other, current);
    await current.act({ type: 'BUY' });
    await inSync(...seats);
    expect(current.game!.phase).toBe('PROPERTY_MANAGEMENT');
    await expectPowerless(third, current);
  });

  it('nem durante um leilão, além de dar lances', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ auctionOnDecline: true }));
    const [current, other] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await current.act({ type: 'ROLL' });
    await current.act({ type: 'DECLINE_PURCHASE' });
    await inSync(...seats);
    expect(current.game!.phase).toBe('AUCTION');
    await expectPowerless(other, current);
    await expectPowerless(current, other);
  });

  it('eliminado não age, e quem está em outra sala não alcança esta partida', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const elsewhere = await startTable(server, ['Duda', 'Edu']);
    const outsider = elsewhere.seats[0]!;
    const before = (await seats[0]!.ok<Session>('game:sync')).game!.state;
    // Usa o identificador da partida alheia, com a própria conexão.
    const forged = { ...seats[0]!.command({ type: 'ROLL' }) };
    expect(await outsider.refused('game:action', forged)).toBe('NOT_ALLOWED');
    expect((await seats[0]!.ok<Session>('game:sync')).game!.state).toEqual(before);

    const quitter = seats[2]!;
    const command = quitter.command({ type: 'ROLL' });
    await quitter.ok('room:leave');
    expect(await quitter.refused('game:action', command)).toBe('NOT_IN_ROOM');
    expect(await quitter.refused('game:sync')).toBe('NOT_IN_ROOM');
  });
});

describe('dados adulterados', () => {
  it('recusa resultado, preço, saldo ou identidade em qualquer mensagem', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [current, other] = [seats[0]!, seats[1]!];
    const before = (await other.ok<Session>('game:sync')).game!.state;
    const base = current.command({ type: 'ROLL' }) as Record<string, unknown>;
    const commands: unknown[] = [
      { ...base, action: { type: 'ROLL', dice: [6, 6] } },
      { ...base, action: { type: 'ROLL', playerId: other.playerId } },
      { ...base, playerId: other.playerId },
      { ...base, cash: 999_999_999 },
      { ...base, state: { players: {} } },
      { ...base, action: { type: 'BUY', price: 1 } },
      { ...base, action: { type: 'BUY', propertyId: 'ipanema' } },
      { ...base, action: { type: 'SET_TIMERS', clockRunning: false, auctionRunning: false } },
      { ...base, action: { type: 'ABANDON', playerId: other.playerId } },
      { ...base, action: { type: 'TIME_UP' } },
      { ...base, action: { type: 'BID', amount: -1 } },
      { ...base, action: { type: 'BID', amount: 0.5 } },
      { ...base, action: { type: 'BID', amount: 1e21 } },
      { ...base, action: { type: 'BID', amount: '10000' } },
      { ...base, action: { type: 'BID', amount: null } },
      { ...base, action: { type: 'PROPOSE_TRADE', toId: other.playerId, offer: { ...nothing, cash: -5 }, request: nothing, acknowledgeMortgages: true } },
      { ...base, action: null },
      { ...base, action: [] },
      { ...base, requestId: 'curto' },
      { ...base, gameId: 7 },
      null,
      'texto',
      [],
      42,
    ];
    for (const command of commands) {
      expect(await current.refused('game:action', command), JSON.stringify(command)).toBe('INVALID_PAYLOAD');
    }
    const others: [keyof ClientToServerEvents, unknown][] = [
      ['player:update', { cash: 5 }],
      ['player:update', { id: other.playerId }],
      ['player:update', { socketId: 'x', hasLeft: true }],
      ['room:settings', settingsWith({ maxPlayers: 99 })],
      ['room:settings', { ...settingsWith(), timeLimitMinutes: 1 }],
      ['room:settings', { ...settingsWith(), presetId: 'classica' }],
      ['room:settings', settingsWith({ startingCash: 100_000_000 })],
      ['room:settings', settingsWith({ salary: -10_000 })],
      ['room:settings', { ...settingsWith(), rules: { startingCash: 1_500_000 } }],
      ['room:settings', { ...settingsWith(), rules: { ...settingsWith().rules, bankReserve: 1 } }],
      ['room:create', { name: 'Zeca', settings: settingsWith({ bail: 1 }) }],
      ['player:remove-absent', { playerId: other.playerId, force: true }],
      ['room:resume', { code: 'ABCDEF', token: { $ne: null } }],
      ['game:history', { beforeSeq: -1 }],
      ['game:history', { beforeSeq: 'x' }],
    ];
    for (const [event, payload] of others) {
      expect(await current.refused(event, payload), `${event} ${JSON.stringify(payload)}`).toBe('INVALID_PAYLOAD');
    }
    expect((await other.ok<Session>('game:sync')).game!.state).toEqual(before);
  });

  it('nomes internos do JavaScript não passam por títulos, jogadores ou propostas', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [current, other] = [seats[0]!, seats[1]!];
    const before = (await other.ok<Session>('game:sync')).game!.state;
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      const actions: GameAction[] = [
        { type: 'BUILD', propertyId: id },
        { type: 'SELL_BUILDING', propertyId: id },
        { type: 'LIQUIDATE_GROUP', groupId: id },
        { type: 'MORTGAGE', propertyId: id },
        { type: 'REDEEM', propertyId: id },
        { type: 'SET_FOR_SALE', propertyId: id, isOn: true },
        { type: 'ACCEPT_TRADE', tradeId: id, acknowledgeMortgages: true },
        { type: 'PROPOSE_TRADE', toId: id, offer: { ...nothing, cash: 1 }, request: { ...nothing, cash: 1 }, acknowledgeMortgages: true },
        { type: 'PROPOSE_TRADE', toId: other.playerId, offer: { ...nothing, propertyIds: [id] }, request: { ...nothing, cash: 1 }, acknowledgeMortgages: true },
        { type: 'PROPOSE_TRADE', toId: other.playerId, offer: { ...nothing, cardIds: [id] }, request: { ...nothing, cash: 1 }, acknowledgeMortgages: true },
      ];
      for (const action of actions) {
        expect(await current.refused('game:action', current.command(action)), `${action.type} ${id}`).toBe('RULE');
      }
      expect(await current.refused('player:remove-absent', { playerId: id })).toBe('NOT_ALLOWED');
    }
    expect((await other.ok<Session>('game:sync')).game!.state).toEqual(before);
    expect(logged).not.toHaveBeenCalled();
  });

  it('eventos que só o servidor envia são ignorados quando vêm de um cliente', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [attacker, victim] = [seats[1]!, seats[0]!];
    const emit = attacker.socket.emit.bind(attacker.socket) as (name: string, ...args: unknown[]) => void;
    const forged = structuredClone(victim.game!);
    forged.players[attacker.playerId]!.cash = 99_000_000;
    emit('game:update', { state: { ...forged, version: 999 }, events: [], serverNow: 0 });
    emit('room:update', { ...victim.room, hostId: attacker.playerId });
    emit('session:replaced');
    emit('player:presence', { playerId: victim.playerId, kind: 'LEFT' });
    await pause(60);
    expect(victim.game!.players[attacker.playerId]!.cash).toBe(CASH);
    expect(victim.notices).toEqual([]);
    const official = (await victim.ok<Session>('game:sync')).game!.state;
    expect(official.players[attacker.playerId]!.cash).toBe(CASH);
  });
});

describe('abuso de frequência e de cargo', () => {
  it('mensagens sem pedido de confirmação também gastam a cota', async () => {
    await server.stop();
    server = await new TestServer({ rateLimitFactor: 1 }).start();
    const flooder = await server.client();
    const emit = flooder.socket.emit.bind(flooder.socket) as (name: string, ...args: unknown[]) => void;
    for (let i = 0; i < 200; i++) emit('game:action', { lixo: i });
    await until(() => flooder.socket.disconnected, 'desconexão de quem inunda');
  });

  it('o que o jogo ignora também gasta: quem inunda é cortado, e a mesa não percebe', async () => {
    await server.stop();
    server = await new TestServer({ rateLimitFactor: 1 }).start();
    const player = await server.client();
    await player.create('Ana');
    // Um evento que não existe, uma sala do protocolo que não existe, uma confirmação solta e um "pong" sem "ping".
    for (const message of ['42["nada",1]', '40/outra,', '43999[1]', '3']) {
      const flooder = await server.client();
      const { transport } = flooder.socket.io.engine as unknown as { transport: { ws: { send(text: string): void } } };
      for (let i = 0; i < 400; i++) transport.ws.send(message);
      await until(() => flooder.socket.disconnected, `corte de quem inunda com ${message}`);
    }
    await player.ok('game:sync');
  });

  it('trocar a senha da sala sem parar não ocupa o processador, e tirá-la é sempre permitido', async () => {
    await server.stop();
    server = await new TestServer({ rateLimitFactor: 1 }).start();
    const host = await server.client();
    await host.create('Ana');
    const answers: string[] = [];
    for (let i = 0; i < 8; i++) answers.push(await host.refused('room:password', { password: `serra ${i} acima` }));
    expect(answers.slice(0, 5)).toEqual(Array(5).fill('ACEITO'));
    expect(answers.at(-1)).toBe('RATE_LIMITED');
    await host.ok('room:password', { password: null });
  });

  it('ninguém enche a mesa de propostas nem de placas, e quem negocia de verdade não percebe o limite', async () => {
    await server.stop();
    server = await new TestServer({ rateLimitFactor: 1 }).start();
    const { seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ startingTitles: 2 }));
    const [ana, bia] = [seats[0]!, seats[1]!];
    const mine = Object.keys(ana.game!.properties).find((id) => ana.game!.properties[id]!.ownerId === ana.playerId)!;
    const propose = (): GameAction => ({ type: 'PROPOSE_TRADE', toId: bia.playerId, offer: { ...nothing, propertyIds: [mine] }, request: { ...nothing, cash: 1_000 }, acknowledgeMortgages: true });
    // Dez idas e vindas seguidas é mais do que uma negociação animada pede.
    for (let i = 0; i < 9; i++) {
      await ana.act(propose());
      await until(() => ana.game!.trades.length === 1, 'proposta');
      await ana.act({ type: 'CANCEL_TRADE', tradeId: ana.game!.trades[0]!.id });
      await until(() => ana.game!.trades.length === 0, 'cancelamento');
    }
    // Propostas e placas saem da mesma conta: trocar de uma para a outra não adianta.
    await ana.act({ type: 'SET_FOR_SALE', propertyId: mine, isOn: true });
    expect(await ana.refused('game:action', ana.command(propose()))).toBe('RATE_LIMITED');
    // Tirar a placa e jogar continuam livres, e o limite de uma pessoa não é o da outra.
    await ana.act({ type: 'SET_FOR_SALE', propertyId: mine, isOn: false });
    expect(await ana.refused('game:action', ana.command({ type: 'SET_FOR_SALE', propertyId: mine, isOn: true }))).toBe('RATE_LIMITED');
    expect(await bia.refused('game:action', bia.command({ ...propose(), toId: ana.playerId, offer: { ...nothing, cash: 1_000 }, request: { ...nothing, propertyIds: [mine] } } as GameAction))).toBe('ACEITO');
    expect(bia.events.filter(({ type }) => type === 'TRADE_PROPOSED').length).toBeLessThanOrEqual(10);
  });

  it('só o anfitrião comanda a sala, e ninguém remove quem está conectado', async () => {
    const [ana, bia, caio] = [await server.client(), await server.client(), await server.client()];
    const code = await ana.create('Ana');
    await bia.join(code, 'Bia');
    await caio.join(code, 'Caio');
    const settings = settingsWith({ maxPlayers: 2, auctionOnDecline: true });
    expect(await bia.refused('room:settings', settings)).toBe('NOT_HOST');
    expect(await bia.refused('game:start')).toBe('NOT_HOST');
    expect(await bia.refused('room:rematch')).toBe('NOT_HOST');
    expect(await bia.refused('player:remove-absent', { playerId: caio.playerId })).toBe('NOT_ALLOWED');
    expect(await ana.refused('player:remove-absent', { playerId: caio.playerId })).toBe('NOT_ALLOWED');
    expect(await ana.refused('room:settings', settings)).toBe('NOT_ALLOWED');
    expect((await caio.ok<Session>('game:sync')).room.players).toHaveLength(3);
  });
});

describe('comando atrasado', () => {
  it('um lance que chega depois não vale no leilão seguinte', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ auctionOnDecline: true }));
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'DECLINE_PURCHASE' });
    await inSync(...seats);
    // Presos na rede: o navegador os reenviaria quando a conexão voltasse.
    const lateBid = first.command({ type: 'BID', amount: 500_000 });
    const latePass = second.command({ type: 'PASS_BID' });
    await first.act({ type: 'PASS_BID' });
    await second.act({ type: 'PASS_BID' });
    await first.act({ type: 'END_TURN' });
    await inSync(...seats);
    server.dice.next(6, 3);
    await second.act({ type: 'ROLL' });
    await second.act({ type: 'DECLINE_PURCHASE' });
    await inSync(...seats);
    expect(first.game!.auction!.propertyId).toBe('barra');
    expect(await first.refused('game:action', lateBid)).toBe('STALE_STEP');
    expect(await second.refused('game:action', latePass)).toBe('STALE_STEP');
    expect((await first.ok<Session>('game:sync')).game!.state.auction!.highestBid).toBeNull();
  });
});
