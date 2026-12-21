import { ROOM_CODE_ALPHABET } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestServer, startTable, turns, until, type TestClient } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer({ hostGraceMs: 60, abandonGraceMs: 80 }).start();
});
afterEach(() => server.stop());

const settings = { maxPlayers: 2, rulesetId: 'tradicional', timeLimitMinutes: null };

async function lobbyOfTwo(): Promise<{ ana: TestClient; bia: TestClient; code: string }> {
  const ana = await server.client();
  const bia = await server.client();
  const code = await ana.create('Ana');
  await bia.join(code, 'Bia');
  await until(() => ana.room!.players.length === 2);
  return { ana, bia, code };
}

describe('salas', () => {
  it('cria com código de seis caracteres e faz do criador o anfitrião', async () => {
    const ana = await server.client();
    const code = await ana.create('Ana');
    expect(code).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`));
    expect(ana.room).toMatchObject({ status: 'LOBBY', hostId: ana.playerId });
  });

  it('avisa todos quando alguém entra, com cor e peão próprios', async () => {
    const ana = await server.client();
    const bia = await server.client();
    const code = await ana.create('Ana');
    await bia.join(code.toLowerCase(), '  Bia  ');
    await until(() => ana.room!.players.length === 2);
    const [first, second] = ana.room!.players;
    expect(second!.name).toBe('Bia');
    expect(first!.color).not.toBe(second!.color);
    expect(first!.pawn).not.toBe(second!.pawn);
  });

  it('mostra prévia antes de entrar, sem dados sensíveis', async () => {
    const ana = await server.client();
    const code = await ana.create('Ana');
    const ack = await (await server.client()).send('room:peek', { code });
    expect(ack).toMatchObject({ ok: true, data: { hostName: 'Ana', status: 'LOBBY' } });
    expect(JSON.stringify(ack)).not.toContain(ana.playerId);
    expect(JSON.stringify(ack)).not.toContain(ana.token);
  });

  it('recusa sala inexistente, cheia, apelido repetido e apelido inválido', async () => {
    const [ana, bia, caio] = [await server.client(), await server.client(), await server.client()];
    expect(await ana.refused('room:join', { code: 'ZZZZZZ', name: 'Ana' })).toBe('ROOM_NOT_FOUND');
    const code = await ana.create('Ana');
    expect(await bia.refused('room:join', { code, name: 'ANA' })).toBe('NAME_TAKEN');
    expect(await bia.refused('room:join', { code, name: 'x' })).toBe('INVALID_PAYLOAD');
    expect(await bia.refused('room:join', { code, name: '<script>' })).toBe('INVALID_PAYLOAD');
    await ana.ok('room:settings', settings);
    await bia.join(code, 'Bia');
    expect(await caio.refused('room:join', { code, name: 'Caio' })).toBe('ROOM_FULL');
  });

  it('limita a sala a seis jogadores', async () => {
    const ana = await server.client();
    const code = await ana.create('Ana');
    for (const name of ['Bia', 'Caio', 'Duda', 'Edu', 'Fabi']) await (await server.client()).join(code, name);
    expect(await (await server.client()).refused('room:join', { code, name: 'Gabi' })).toBe('ROOM_FULL');
  });

  it('não deixa dois jogadores com a mesma cor ou peão', async () => {
    const { ana, bia } = await lobbyOfTwo();
    const { color, pawn } = ana.room!.players[0]!;
    expect(await bia.refused('player:update', { color })).toBe('CHOICE_TAKEN');
    expect(await bia.refused('player:update', { pawn })).toBe('CHOICE_TAKEN');
    await bia.ok('player:update', { color: 'rosa', pawn: 'tucano', name: 'Beatriz', ready: true });
    await until(() => ana.room!.players[1]!.ready);
    expect(ana.room!.players[1]).toMatchObject({ color: 'rosa', pawn: 'tucano', name: 'Beatriz' });
  });

  it('só o anfitrião muda regras e inicia; mudar regra desmarca quem estava pronto', async () => {
    const { ana, bia } = await lobbyOfTwo();
    await bia.ok('player:update', { ready: true });
    expect(await bia.refused('room:settings', settings)).toBe('NOT_HOST');
    expect(await bia.refused('game:start')).toBe('NOT_HOST');
    await ana.ok('room:settings', { ...settings, rulesetId: 'leilao', timeLimitMinutes: 30 });
    await until(() => bia.room!.settings.rulesetId === 'leilao');
    expect(bia.room!.players[1]!.ready).toBe(false);
  });

  it('não inicia com um jogador só', async () => {
    const ana = await server.client();
    await ana.create('Ana');
    expect(await ana.refused('game:start')).toBe('NOT_ENOUGH_PLAYERS');
  });

  it('transfere o cargo quando o anfitrião sai', async () => {
    const { ana, bia } = await lobbyOfTwo();
    await ana.ok('room:leave');
    await until(() => bia.room!.hostId === bia.playerId);
    expect(bia.room!.players).toHaveLength(1);
  });

  it('transfere o cargo se o anfitrião cair e não voltar no prazo', async () => {
    const { ana, bia } = await lobbyOfTwo();
    ana.socket.disconnect();
    await until(() => bia.room!.players[0]!.connected === false);
    expect(bia.room!.hostId).toBe(ana.playerId);
    await until(() => bia.room!.hostId === bia.playerId, 'novo anfitrião');
  });

  it('não inicia com alguém sem conexão, mas o anfitrião pode liberar a vaga', async () => {
    const { ana, bia } = await lobbyOfTwo();
    bia.socket.disconnect();
    await until(() => ana.room!.players[1]!.connected === false);
    expect(await ana.refused('game:start')).toBe('NOT_ALLOWED');
    await ana.ok('player:remove-absent', { playerId: bia.playerId });
    expect(ana.room!.players).toHaveLength(1);
  });

  it('o anfitrião tira do lobby alguém conectado, que fica sabendo e perde o token', async () => {
    const { ana, bia, code } = await lobbyOfTwo();
    await ana.ok('player:kick', { playerId: bia.playerId });
    await until(() => bia.notices.includes('KICKED'));
    expect(ana.room!.players.map(({ name }) => name)).toEqual(['Ana']);
    expect(await bia.refused('player:update', { ready: true })).toBe('NOT_IN_ROOM');
    expect(await bia.refused('room:resume', { code, token: bia.token })).toBe('INVALID_TOKEN');
    // O que acontece na sala não chega mais a quem saiu.
    const seen = bia.room;
    await ana.ok('room:settings', settings);
    expect(bia.room).toBe(seen);
    // Sem contas não há como proibir a volta: com o código, a pessoa entra como qualquer outra.
    await bia.join(code, 'Bia');
    expect(ana.room!.players).toHaveLength(2);
  });

  it('só o anfitrião tira alguém, só do lobby, e nunca a si mesmo', async () => {
    const { ana, bia, code } = await lobbyOfTwo();
    expect(await bia.refused('player:kick', { playerId: ana.playerId })).toBe('NOT_HOST');
    expect(await ana.refused('player:kick', { playerId: ana.playerId })).toBe('NOT_ALLOWED');
    expect(await ana.refused('player:kick', { playerId: 'ninguem' })).toBe('NOT_ALLOWED');
    expect(await ana.refused('player:kick', {})).toBe('INVALID_PAYLOAD');
    const outsider = await server.client();
    expect(await outsider.refused('player:kick', { playerId: bia.playerId })).toBe('NOT_IN_ROOM');
    await ana.ok('game:start');
    expect(await ana.refused('player:kick', { playerId: bia.playerId })).toBe('ROOM_STARTED');
    expect(server.roomIsSaved(code)).toBe(true);
  });

  it('se a gravação falhar, ninguém é tirado nem avisado', async () => {
    const { ana, bia } = await lobbyOfTwo();
    server.database.failNext('saveRoom');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await ana.refused('player:kick', { playerId: bia.playerId })).toBe('INTERNAL');
    log.mockRestore();
    await bia.ok('player:update', { ready: true });
    expect(bia.notices).toEqual([]);
  });

  it('não aceita entrada depois do início', async () => {
    const { code } = await startTable(server, ['Ana', 'Bia']);
    expect(await (await server.client()).refused('room:join', { code, name: 'Caio' })).toBe('ROOM_STARTED');
  });
});

describe('lobby esquecido', () => {
  it('some em 24 horas, sem esperar os 30 dias das partidas', async () => {
    const ana = await server.client();
    const [recent, old] = [await ana.create('Ana'), await (await server.client()).create('Bia')];
    ana.socket.disconnect();
    await server.close();
    server.ageRoom(recent, 23);
    server.ageRoom(old, 25);
    await server.start();
    expect(server.roomIsSaved(recent)).toBe(true);
    expect(server.roomIsSaved(old)).toBe(false);
    expect(await (await server.client()).refused('room:peek', { code: old })).toBe('ROOM_NOT_FOUND');
  });

  it('fica enquanto houver alguém nele, mesmo sem nada mudar', async () => {
    const { ana, code } = await lobbyOfTwo();
    server.ageRoom(code, 100);
    await server.sweep();
    expect(server.roomIsSaved(code)).toBe(true);
    await ana.ok('game:start');
  });

  it('não leva junto a sala que já teve partida, nem a que voltou ao lobby', async () => {
    const playing = await startTable(server, ['Ana', 'Bia']);
    const again = await startTable(server, ['Caio', 'Duda']);
    await again.seats[0]!.ok('room:leave');
    await until(() => again.seats[1]!.room!.status === 'FINISHED');
    await again.seats[1]!.ok('room:rematch');
    await server.close();
    for (const { code } of [playing, again]) server.ageRoom(code, 25);
    await server.start();
    expect([playing.code, again.code].map((code) => server.roomIsSaved(code))).toEqual([true, true]);
  });

  it('quem volta no instante da limpeza encontra a sala inteira, ou é avisado de que ela não existe', async () => {
    for (let delay = 0; delay < 12; delay++) {
      const ana = await server.client();
      const code = await ana.create('Ana');
      const { token } = ana;
      await server.close();
      server.ageRoom(code, 25);
      // Sobe com a sala ainda recente, para a limpeza da partida não a levar antes da disputa.
      server.ageRoom(code, 1);
      await server.start();
      server.ageRoom(code, 25);
      const back = await server.client();
      const sweeping = server.sweep();
      await turns(delay);
      const ack = await back.send('room:resume', { code, token });
      await sweeping;
      expect(server.roomIsSaved(code)).toBe(ack.ok);
      if (ack.ok) await back.ok('player:update', { ready: true });
      else expect(ack.error.code).toBe('ROOM_NOT_FOUND');
    }
  });
});

describe('segurança da conexão', () => {
  it('recusa origem de outro site e aceita a própria', async () => {
    await expect(server.client({ origin: 'https://outro-site.example' })).rejects.toThrow();
    await expect(server.client({ origin: `http://localhost:${server.port}` })).resolves.toBeDefined();
  });

  it('recusa comandos de quem não está na sala', async () => {
    const intruder = await server.client();
    expect(await intruder.refused('game:start')).toBe('NOT_IN_ROOM');
    expect(await intruder.refused('game:sync')).toBe('NOT_IN_ROOM');
  });

  it('recusa token errado', async () => {
    const ana = await server.client();
    const code = await ana.create('Ana');
    const token = 'x'.repeat(43);
    expect(await (await server.client()).refused('room:resume', { code, token })).toBe('INVALID_TOKEN');
  });

  it('limita a frequência de mensagens', async () => {
    const strict = await new TestServer({ rateLimitFactor: 1 }).start();
    try {
      const ana = await strict.client();
      await ana.create('Ana');
      const codes = await Promise.all(Array.from({ length: 60 }, () => ana.refused('game:sync')));
      expect(codes).toContain('RATE_LIMITED');
    } finally {
      await strict.stop();
    }
  });

  it('limita tentativas de adivinhar códigos, mesmo trocando de conexão', async () => {
    const strict = await new TestServer({ rateLimitFactor: 1 }).start();
    try {
      const codes: string[] = [];
      for (let i = 0; i < 35; i++) {
        codes.push(await (await strict.client()).refused('room:peek', { code: 'ZZZZZZ' }));
      }
      expect(codes[0]).toBe('ROOM_NOT_FOUND');
      expect(codes.at(-1)).toBe('RATE_LIMITED');
    } finally {
      await strict.stop();
    }
  });
});
