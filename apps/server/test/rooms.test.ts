import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOM_CODE_ALPHABET } from '@rota/shared';
import Database from 'better-sqlite3';
import type { Session } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestServer, settingsWith, startTable, turns, until, type TestClient } from './harness';

let server: TestServer;
beforeEach(async () => {
  server = await new TestServer({ hostGraceMs: 60, abandonGraceMs: 80 }).start();
});
afterEach(() => server.stop());

const settings = settingsWith({ maxPlayers: 2 });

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
    await ana.ok('room:settings', settingsWith({ maxPlayers: 2, auctionOnDecline: true, timeLimitMinutes: 30 }));
    await until(() => bia.room!.settings.rules.auctionOnDecline);
    expect(bia.room!.players[1]!.ready).toBe(false);
  });

  it('a sala pode nascer com regras próprias, e é com elas que a partida começa', async () => {
    const chosen = settingsWith({ startingCash: 2_000_000, salary: 150_000, housesPerHotel: 3, hotelRentPercent: 150, maxPlayers: 3 });
    const [ana, bia] = [await server.client(), await server.client()];
    const code = await ana.create('Ana', { settings: chosen });
    expect(ana.room!.settings).toEqual(chosen);
    // Quem recebe o convite vê as regras antes de entrar.
    expect(await bia.ok('room:peek', { code })).toMatchObject({ settings: chosen });
    await bia.join(code, 'Bia');
    await ana.ok('game:start');
    await until(() => bia.game !== null);
    expect(bia.me.cash).toBe(2_000_000);
    expect(bia.game!.ruleset).toMatchObject({
      id: 'personalizada',
      economy: { salary: 150_000, housesPerHotel: 3, hotelRentPercent: 150 },
    });
  });

  it('sem escolher nada, a sala é a Clássica', async () => {
    const ana = await server.client();
    await ana.create('Ana');
    expect(ana.room!.settings).toEqual(settingsWith());
  });

  it('fora do limite é recusado ao criar e ao mudar, e as regras ficam como estavam', async () => {
    const { ana } = await lobbyOfTwo();
    const before = ana.room!.settings;
    for (const rules of [{ startingCash: 4_050_000 }, { salary: 0 }, { bail: 55_555 }, { decisionSeconds: 29 }, { hotelRentPercent: 99 }]) {
      expect(await ana.refused('room:settings', settingsWith(rules)), JSON.stringify(rules)).toBe('INVALID_PAYLOAD');
      const other = await server.client();
      expect(await other.refused('room:create', { name: 'Caio', settings: settingsWith(rules) })).toBe('INVALID_PAYLOAD');
    }
    expect((await ana.ok<Session>('game:sync')).room.settings).toEqual(before);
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

describe('sala com senha', () => {
  const password = 'pão de queijo';

  /** O que está gravado na coluna da senha, e todo o texto que o banco guarda. */
  function saved(code: string): { hash: string | null } {
    const db = new Database(server.databaseFile, { readonly: true });
    const hash = db.prepare('SELECT passwordHash FROM Room WHERE code = ?').pluck().get(code) as string | null;
    db.close();
    return { hash };
  }

  it('só entra quem tem o código e a senha', async () => {
    const [ana, bia] = [await server.client(), await server.client()];
    const code = await ana.create('Ana', { password });
    expect(ana.room!.hasPassword).toBe(true);
    expect(await bia.refused('room:join', { code, name: 'Bia' })).toBe('PASSWORD_REQUIRED');
    expect(await bia.refused('room:join', { code, name: 'Bia', password: 'pão de batata' })).toBe('WRONG_PASSWORD');
    expect(await bia.refused('room:join', { code, name: 'Bia', password: '' })).toBe('WRONG_PASSWORD');
    // Maiúsculas contam, e o acento digitado em duas partes é a mesma letra.
    expect(await bia.refused('room:join', { code, name: 'Bia', password: password.toUpperCase() })).toBe('WRONG_PASSWORD');
    await bia.join(code, 'Bia', password.normalize('NFD'));
    expect(ana.room!.players).toHaveLength(2);
  });

  it('quem só tem o código não descobre quem está na mesa, se há vaga nem que apelidos estão em uso', async () => {
    const [ana, bia, caio] = [await server.client(), await server.client(), await server.client()];
    const code = await ana.create('Ana', { password });
    await ana.ok('room:settings', settings);
    await bia.join(code, 'Bia', password);
    expect(await caio.send('room:peek', { code })).toEqual({ ok: true, data: { code, status: 'LOBBY', hasPassword: true, allowsSpectators: false } });
    expect(await caio.refused('room:join', { code, name: 'Ana' })).toBe('PASSWORD_REQUIRED');
    expect(await caio.refused('room:join', { code, name: 'Ana', password: 'errada' })).toBe('WRONG_PASSWORD');
    expect(await caio.refused('room:join', { code, name: 'Ana', password })).toBe('ROOM_FULL');
  });

  it('recusa senha em branco, curta, longa, com espaço nas pontas ou caractere invisível, dizendo por quê', async () => {
    const ana = await server.client();
    const refusal = async (bad: string): Promise<string> => {
      const ack = await ana.send('room:create', { name: 'Ana', password: bad });
      return ack.ok ? 'ACEITA' : `${ack.error.code} ${ack.error.message}`;
    };
    expect(await refusal('')).toMatch(/^INVALID_PAYLOAD .*pelo menos 4/);
    expect(await refusal('    ')).toMatch(/^INVALID_PAYLOAD .*espaço/);
    expect(await refusal('abc')).toMatch(/^INVALID_PAYLOAD .*pelo menos 4/);
    expect(await refusal(' abcd')).toMatch(/^INVALID_PAYLOAD .*espaço/);
    expect(await refusal('abcd ')).toMatch(/^INVALID_PAYLOAD .*espaço/);
    expect(await refusal('ab\u0007cd')).toMatch(/^INVALID_PAYLOAD .*não aparece/);
    expect(await refusal('a'.repeat(65))).toMatch(/^INVALID_PAYLOAD .*no máximo 64/);
    expect(await refusal('a'.repeat(5_000))).toMatch(/^INVALID_PAYLOAD .*no máximo 64/);
    for (const fine of ['4829', 'serra e mar '.repeat(6).slice(0, 64), 'dois mundos', '🎲🏆🎯🎪']) expect(await refusal(fine)).toBe('ACEITA');
  });

  it('recusa a senha que alguém tentaria primeiro, e aceita as outras curtas', async () => {
    const ana = await server.client();
    await ana.create('Ana');
    for (const obvious of ['1234', '0000', '1212', '4321', '7890', '123456', 'abcd', 'AAAA', 'Senha', 'rota da fortuna']) {
      const ack = await ana.send('room:password', { password: obvious });
      expect([obvious, ack.ok ? 'ACEITA' : ack.error.message]).toEqual([obvious, expect.stringContaining('primeiras que alguém tentaria')]);
    }
    for (const fine of ['4829', 'caju', 'mar aberto', '1235', 'pão de queijo']) await ana.ok('room:password', { password: fine });
  });

  it('o anfitrião troca e tira a senha no lobby, sem mexer com quem já entrou', async () => {
    const [ana, bia, caio] = [await server.client(), await server.client(), await server.client()];
    const code = await ana.create('Ana', { password });
    await bia.join(code, 'Bia', password);
    await bia.ok('player:update', { ready: true });
    expect(await bia.refused('room:password', { password: 'da bia' })).toBe('NOT_HOST');
    expect(await ana.refused('room:password', { password: '   ' })).toBe('INVALID_PAYLOAD');
    expect(await ana.refused('room:password', {})).toBe('INVALID_PAYLOAD');

    await ana.ok('room:password', { password: 'outra senha' });
    expect(await caio.refused('room:join', { code, name: 'Caio', password })).toBe('WRONG_PASSWORD');
    // A senha não é regra do jogo: quem confirmou continua confirmado, e quem está dentro volta sem ela.
    expect(ana.room!.players[1]).toMatchObject({ name: 'Bia', ready: true, connected: true });
    const back = await server.client();
    await back.resume(code, bia.token);

    await ana.ok('room:password', { password: null });
    await until(() => back.room!.hasPassword === false);
    await caio.join(code, 'Caio');
    await ana.ok('game:start');
    expect(await ana.refused('room:password', { password })).toBe('ROOM_STARTED');
  });

  it('continua valendo depois que o servidor reinicia', async () => {
    const ana = await server.client();
    const code = await ana.create('Ana', { password });
    await server.restart();
    const bia = await server.client();
    expect(await bia.refused('room:join', { code, name: 'Bia' })).toBe('PASSWORD_REQUIRED');
    await bia.join(code, 'Bia', password);
    expect(bia.room!.hasPassword).toBe(true);
  });

  it('é guardada só como hash com sal, que não vai para nenhum participante nem para o log', async () => {
    const [ana, bia] = [await server.client(), await server.client()];
    const seen: unknown[] = [];
    for (const client of [ana, bia]) client.socket.onAny((...args) => seen.push(args));
    const code = await ana.create('Ana', { password });
    const other = await (await server.client()).create('Eva', { password });
    const { hash } = saved(code);
    expect(hash).toMatch(/^scrypt-14-8-5-[0-9a-f]{32}-[0-9a-f]{64}$/);
    expect(saved(other).hash).not.toBe(hash);

    const joined = await bia.send('room:join', { code, name: 'Bia', password });
    seen.push(joined, await bia.send('game:sync'), await bia.send('room:peek', { code }));
    await ana.ok('game:start');
    await until(() => bia.game !== null);
    seen.push(bia.room, bia.game);
    const [, , , , salt, key] = hash!.split('-');
    for (const secret of [password, 'scrypt', salt!, key!]) expect(JSON.stringify(seen)).not.toContain(secret);

    const lines: string[] = [];
    const log = vi.spyOn(console, 'error').mockImplementation((line: string) => void lines.push(line));
    // O Prisma copia os dados recusados para a mensagem do erro.
    server.database.failNext('saveRoom', `dados recusados: { passwordHash: "${hash}" }`);
    expect(await (await server.client()).refused('room:create', { name: 'Duda', password })).toBe('INTERNAL');
    log.mockRestore();
    expect(lines).toHaveLength(1);
    for (const secret of [password, salt!, key!]) expect(lines[0]).not.toContain(secret);
    const files = readdirSync(dirname(server.databaseFile)).map((name) => readFileSync(join(dirname(server.databaseFile), name)));
    for (const content of files) expect(content.includes(password)).toBe(false);
  });

  it('se a gravação falhar, a senha antiga continua valendo', async () => {
    const [ana, bia] = [await server.client(), await server.client()];
    const code = await ana.create('Ana', { password });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.database.failNext('saveRoom');
    expect(await ana.refused('room:password', { password: null })).toBe('INTERNAL');
    log.mockRestore();
    expect(await bia.refused('room:join', { code, name: 'Bia' })).toBe('PASSWORD_REQUIRED');
  });

  it('erros seguidos custam uma espera que cresce, por endereço, e acertar não é punido', async () => {
    const strict = await new TestServer({ rateLimitFactor: 1, trustProxy: true }).start();
    try {
      const from = (address: string): Promise<TestClient> => strict.client({ 'x-forwarded-for': address });
      const ana = await from('203.0.113.1');
      const code = await ana.create('Ana', { password });
      const guess = async (address: string, attempt = 'chute'): Promise<string> => {
        const ack = await (await from(address)).send('room:join', { code, name: 'Bia', password: attempt });
        return ack.ok ? 'ACEITO' : `${ack.error.code} ${ack.error.message}`;
      };
      for (let i = 0; i < 4; i++) expect(await guess('203.0.113.7')).toMatch(/^WRONG_PASSWORD/);
      // Trocar de conexão não adianta, e nem a senha certa passa durante a espera.
      expect(await guess('203.0.113.7')).toMatch(/^RATE_LIMITED .*Espere 2 segundos/);
      expect(await guess('203.0.113.7', password)).toMatch(/^RATE_LIMITED/);
      expect(await guess('203.0.113.8', password)).toBe('ACEITO');
    } finally {
      await strict.stop();
    }
  });

  it('dividir os chutes entre muitos endereços esbarra no limite da sala, e as outras seguem livres', async () => {
    const strict = await new TestServer({ rateLimitFactor: 1, trustProxy: true, maxConnectionsPerIp: 100 }).start();
    try {
      const ana = await strict.client();
      const [code, other] = [await ana.create('Ana', { password }), await (await strict.client()).create('Eva', { password })];
      const answers: string[] = [];
      // O limite se repõe com o tempo: em uma máquina ocupada são precisos mais chutes para esgotá-lo.
      while (answers.length < 90 && !answers.includes('RATE_LIMITED')) {
        const visitor = await strict.client({ 'x-forwarded-for': `198.51.100.${answers.length}` });
        answers.push(await visitor.refused('room:join', { code, name: 'Bia', password: 'chute' }));
      }
      expect(answers.slice(0, 30).every((answer) => answer === 'WRONG_PASSWORD')).toBe(true);
      expect(answers).toContain('RATE_LIMITED');
      await (await strict.client({ 'x-forwarded-for': '198.51.100.200' })).join(other, 'Bia', password);
      expect(ana.room!.players).toHaveLength(1);
    } finally {
      await strict.stop();
    }
  }, 30_000);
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

  it('nem o prazo das partidas apaga uma sala com gente dentro; vazia, ela some na limpeza seguinte', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    server.ageRoom(code, 24 * 40);
    await server.sweep();
    expect(server.roomIsSaved(code)).toBe(true);
    await seats[0]!.act({ type: 'ROLL' });
    await server.close();
    server.ageRoom(code, 24 * 40);
    await server.start();
    expect(server.roomIsSaved(code)).toBe(false);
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
