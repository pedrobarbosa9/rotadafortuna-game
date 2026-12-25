import { playReplay } from '@rota/game-engine';
import { MAX_SPECTATORS, replaySchema, type Replay, type RoomPreview, type SpectatorView } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestServer, pause, settingsWith, startTable, until, type TestClient } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer().start();
});
afterEach(() => server.stop());

const OPEN = settingsWith({ allowsSpectators: true });

/** Uma conexão que só assiste. */
async function watch(code: string, password?: string): Promise<{ client: TestClient; view: SpectatorView }> {
  const client = await server.client();
  const view = await client.ok<SpectatorView>('room:spectate', { code, ...(password === undefined ? {} : { password }) }, (data) => {
    client.room = data.room;
    client.game = data.game?.state ?? null;
  });
  return { client, view };
}

describe('só assistir', () => {
  it('é recusado enquanto a sala não permitir, e a prévia diz se permite', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    const visitor = await server.client();
    expect(await visitor.refused('room:spectate', { code })).toBe('NOT_ALLOWED');
    await host.ok('room:settings', OPEN);
    expect(await visitor.ok<RoomPreview>('room:peek', { code })).toMatchObject({ settings: { allowsSpectators: true } });
    await visitor.ok('room:spectate', { code });
    await until(() => host.room!.spectators === 1, 'contagem');
    visitor.socket.disconnect();
    await until(() => host.room!.spectators === 0, 'contagem de volta');
  });

  it('recebe a mesa inteira, sem segredo, token nem identidade, e não consegue fazer nada', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], OPEN);
    const { client, view } = await watch(code);
    const { draw } = server.savedGame().decks.OPORTUNIDADE;
    expect(Object.keys(view).sort()).toEqual(['game', 'room']);
    expect(view.game!.state.decks.OPORTUNIDADE).toEqual({ draw: 16, discard: 0 });
    expect(JSON.stringify(view)).not.toContain(draw[0]);
    expect(JSON.stringify(view)).not.toMatch(/token/i);

    server.dice.next(3, 4);
    await seats[0]!.act({ type: 'ROLL' });
    await until(() => client.game?.version === seats[0]!.game!.version, 'jogada na plateia');
    expect(client.game).toEqual(seats[0]!.game);
    expect(client.events).toEqual(seats[0]!.events.filter(({ seq }) => seq > view.game!.state.eventSeq));
    expect((await client.ok<unknown[]>('game:history', { beforeSeq: 4 })).length).toBeGreaterThan(0);

    const target = { playerId: seats[1]!.playerId };
    for (const [event, payload] of [
      ['game:action', client.command({ type: 'BUY' })],
      ['game:start', undefined],
      ['game:end-bots', undefined],
      ['game:sync', undefined],
      ['room:settings', OPEN],
      ['room:bot-pace', { botDelayMs: 500 }],
      ['room:add-bot', undefined],
      ['room:react', { reaction: 'gostei' }],
      ['room:leave', undefined],
      ['room:rematch', undefined],
      ['player:kick', target],
      ['player:remove-absent', target],
      ['player:bot-takeover', target],
      ['player:update', { name: 'Intruso' }],
    ] as const) {
      expect([event, await client.refused(event, payload)]).toEqual([event, 'NOT_IN_ROOM']);
    }
  });

  it('com senha na sala, também precisa dela', async () => {
    const host = await server.client();
    const code = await host.create('Ana', { password: 'caju-doce', settings: OPEN });
    const visitor = await server.client();
    expect(await visitor.ok('room:peek', { code })).toEqual({ code, status: 'LOBBY', hasPassword: true, allowsSpectators: true });
    expect(await visitor.refused('room:spectate', { code })).toBe('PASSWORD_REQUIRED');
    expect(await visitor.refused('room:spectate', { code, password: 'errada' })).toBe('WRONG_PASSWORD');
    await visitor.ok('room:spectate', { code, password: 'caju-doce' });
    // Pedir de novo, na mesma conexão, só atualiza: não cobra a senha outra vez.
    await visitor.ok('room:spectate', { code });
    expect(host.room!.spectators).toBe(1);
  });

  it(`cabem ${MAX_SPECTATORS}, e eles não ocupam os lugares de quem joga`, async () => {
    const host = await server.client();
    const code = await host.create('Ana', { settings: settingsWith({ allowsSpectators: true, maxPlayers: 2 }) });
    for (let i = 0; i < MAX_SPECTATORS; i++) await watch(code);
    expect(await (await server.client()).refused('room:spectate', { code })).toBe('ROOM_FULL');
    await (await server.client()).join(code, 'Bia');
    expect(host.room).toMatchObject({ spectators: MAX_SPECTATORS, players: [{ name: 'Ana' }, { name: 'Bia' }] });
  });

  it('não faz a mesa andar: sem quem joga, o relógio e os bots param', async () => {
    const host = await server.client();
    const code = await host.create('Ana', { settings: settingsWith({ allowsSpectators: true, timeLimitMinutes: 30 }) });
    for (let i = 0; i < 2; i++) await host.ok('room:add-bot');
    await host.ok('game:start');
    const { client } = await watch(code);
    host.socket.disconnect();
    await until(() => client.game!.clock!.runningSince === null, 'relógio parado');
    const { version } = client.game!;
    await pause(80);
    expect(client.game!.version).toBe(version);
  });

  it('perde a vista quando o anfitrião fecha a plateia ou a sala acaba, e a página fica sabendo por quê', async () => {
    const host = await server.client();
    const code = await host.create('Ana', { settings: OPEN });
    const first = (await watch(code)).client;
    await host.ok('player:update', { ready: true });
    await host.ok('room:settings', settingsWith());
    await until(() => first.notices.includes('SPECTATORS_OFF'), 'aviso');
    expect(host.room).toMatchObject({ spectators: 0, players: [{ ready: true }] });
    await host.ok('room:settings', OPEN);
    await first.ok('room:spectate', { code });
    await host.ok('room:leave');
    await until(() => first.notices.includes('CLOSED'), 'fim da sala');
    expect(await first.refused('game:history', { beforeSeq: 2 })).toBe('NOT_IN_ROOM');
  });

  it('quem assistia pode entrar para jogar, e quem jogava pode passar a assistir', async () => {
    const host = await server.client();
    const code = await host.create('Ana', { settings: OPEN });
    const { client } = await watch(code);
    await client.join(code, 'Bia');
    await until(() => host.room!.spectators === 0 && host.room!.players.length === 2, 'troca');
    // Continua recebendo os avisos da sala depois de deixar a plateia.
    await host.ok('room:add-bot');
    await until(() => client.room!.players.length === 3, 'aviso a quem entrou');

    await client.ok('room:spectate', { code });
    await until(() => host.room!.spectators === 1 && !host.room!.players[1]!.connected, 'volta à plateia');
    await host.ok('room:add-bot');
    await until(() => client.room!.players.length === 4, 'aviso a quem assiste');
  });
});

describe('reações', () => {
  it('chegam à sala inteira, com quem mandou, e a mais ninguém', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], OPEN);
    const { client: audience } = await watch(code);
    const other = await startTable(server, ['Caio', 'Duda']);
    const { version } = seats[0]!.game!;
    await seats[0]!.ok('room:react', { reaction: 'boaSorte' });
    const expected = [`${seats[0]!.playerId}:boaSorte`];
    await until(() => [...seats, audience].every(({ reactions }) => reactions.length === 1), 'reação');
    for (const { reactions } of [...seats, audience]) expect(reactions).toEqual(expected);
    for (const { reactions } of other.seats) expect(reactions).toEqual([]);
    // Não é jogada: não muda a versão da partida nem vira histórico.
    expect(seats[0]!.game!.version).toBe(version);
    expect(server.audit()).toEqual([]);
  });

  it('só as da lista: texto livre, chave herdada e campo a mais são recusados', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    for (const payload of [{ reaction: 'oi, gente' }, { reaction: 'constructor' }, { reaction: '👍' }, { reaction: 'gostei', text: 'x' }, {}, null]) {
      expect(await seats[0]!.refused('room:react', payload)).toBe('INVALID_PAYLOAD');
    }
  });
});

describe('reações no limite de verdade', () => {
  it('uma a cada 2 segundos por pessoa, e 20 por minuto na sala', async () => {
    const strict = await new TestServer({ rateLimitFactor: 1 }).start();
    try {
      const { seats } = await startTable(strict, ['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Gil']);
      const [ana] = seats as [TestClient];
      expect(await ana.refused('room:react', { reaction: 'gostei' })).toBe('ACEITO');
      expect(await ana.refused('room:react', { reaction: 'gostei' })).toBe('RATE_LIMITED');
      let accepted = 1;
      for (let round = 0; round < 4; round++) {
        if (round > 0) await pause(2_050);
        for (const client of seats.slice(round === 0 ? 1 : 0)) {
          if ((await client.refused('room:react', { reaction: 'festa' })) === 'ACEITO') accepted += 1;
        }
      }
      // São 24 tentativas dentro do limite de cada pessoa. A sala deixa passar 20, e as que o tempo repôs.
      expect(accepted).toBeGreaterThanOrEqual(20);
      expect(accepted).toBeLessThanOrEqual(23);
    } finally {
      await strict.stop();
    }
  }, 20_000);
});

describe('replay', () => {
  async function finished(): Promise<{ client: TestClient; audience: TestClient; other: TestClient }> {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], OPEN);
    const [first, second] = seats as [TestClient, TestClient];
    const { client: audience } = await watch(code);
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    await first.act({ type: 'END_TURN' });
    await second.ok('room:leave');
    await until(() => first.game!.phase === 'GAME_OVER', 'fim');
    return { client: first, audience, other: second };
  }

  it('só sai depois do fim: antes, diria as cartas que ainda vão sair', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio'], OPEN);
    expect(await seats[0]!.refused('game:replay')).toBe('NOT_ALLOWED');
    expect(await (await watch(code)).client.refused('game:replay')).toBe('NOT_ALLOWED');
  });

  it('refaz a mesma partida, para quem jogou e para quem assistiu', async () => {
    const { client, audience, other } = await finished();
    const replay = await client.ok<Replay>('game:replay');
    expect(replaySchema.parse(replay)).toEqual(replay);
    expect(await audience.ok<Replay>('game:replay')).toEqual(replay);
    expect(await other.refused('game:replay')).toBe('NOT_IN_ROOM');
    const frames = [...playReplay(replay)];
    expect(frames.at(-1)!.state).toEqual(server.savedGame());
    expect(frames.flatMap(({ events }) => events)).toEqual(server.savedEvents());
    expect(JSON.stringify(replay)).not.toMatch(/token/i);
  });

  it('atravessa quedas, relógio e reinício do servidor sem mudar um evento', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ timeLimitMinutes: 30, auctionOnDecline: true }));
    const [first, second] = seats as [TestClient, TestClient];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'DECLINE_PURCHASE' });
    await first.act({ type: 'BID', amount: 10_000 });
    const tokens = [first.token, second.token];
    await server.restart();
    const [a, b] = [await server.client(), await server.client()];
    await a.resume(code, tokens[0]!);
    await b.resume(code, tokens[1]!);
    await b.act({ type: 'PASS_BID' });
    b.socket.disconnect();
    await until(() => !a.room!.players.find(({ id }) => id === b.playerId)!.connected, 'queda');
    await a.act({ type: 'END_TURN' });
    expect(server.replayProblems()).toEqual([]);
  });

  it('de uma partida que começou sem guardar os passos, diz que não há', async () => {
    const { client } = await finished();
    server.forgetSteps(3);
    const ack = await client.send('game:replay');
    expect(ack).toMatchObject({ ok: false, error: { code: 'NOT_ALLOWED', message: expect.stringMatching(/ainda não guardava o replay/) as string } });
  });
});
