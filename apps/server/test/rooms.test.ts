import { ROOM_CODE_ALPHABET } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestServer, startTable, until, type TestClient } from './harness';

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

  it('não aceita entrada depois do início', async () => {
    const { code } = await startTable(server, ['Ana', 'Bia']);
    expect(await (await server.client()).refused('room:join', { code, name: 'Caio' })).toBe('ROOM_STARTED');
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
