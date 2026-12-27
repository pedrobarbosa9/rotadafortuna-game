import { playReplay, styleOfBot } from '@rota/game-engine';
import { chooseBotMove, seededRng } from '@rota/game-engine/testing';
import { FAST_BOT_DELAY_MS, replaySchema, type GameAction, type GameEvent, type GameState, type RoomPreview } from '@rota/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BotPlayer } from '../src/game/botPlayer';
import type { Room } from '../src/rooms/room';
import { cryptoRng } from '../src/services/identity';
import { steadyNow } from '../src/services/steadyClock';
import { TestServer, inSync, pause, settingsWith, startTable, until, type TestClient } from './harness';

const GRACE_MS = 120;
let server: TestServer;
beforeEach(async () => {
  server = await new TestServer({ abandonGraceMs: GRACE_MS }).start();
});
afterEach(() => server.stop());

const bots = (client: TestClient) => client.room!.players.filter((player) => player.isBot);
const seatOf = (client: TestClient, playerId: string) => client.room!.players.find((player) => player.id === playerId)!;

/** Uma pessoa e alguns bots, com a partida começada. */
async function tableWithBots(count: number, settings = settingsWith()): Promise<TestClient> {
  const host = await server.client();
  await host.create('Ana', { settings });
  for (let i = 0; i < count; i++) await host.ok('room:add-bot');
  await host.ok('game:start');
  await until(() => host.game !== null, 'início');
  return host;
}

/** Joga pela pessoa, com a mesma cabeça do bot, até a condição valer. Os bots da sala jogam sozinhos. */
async function playUntil(people: TestClient[], done: () => boolean, seed = 5, choose = (action: GameAction): GameAction => action): Promise<void> {
  const rng = seededRng(seed);
  const [leader] = people;
  for (let i = 0; i < 12_000 && !done(); i++) {
    const { playerId, action } = chooseBotMove(leader!.game as unknown as GameState, rng);
    const { version } = leader!.game!;
    const actor = people.find((client) => client.playerId === playerId);
    // Um bot pode ter mudado a mesa no caminho: a recusa é normal, e a próxima volta decide de novo.
    if (actor) await actor.send('game:action', actor.command(choose(action)));
    else await until(() => leader!.game!.version !== version || done(), `jogada do bot na fase ${leader!.game!.phase}`);
  }
}

describe('bots no lobby', () => {
  it('só o anfitrião adiciona; cada um tem nome, cor e peão próprios e já está pronto', async () => {
    const host = await server.client();
    const code = await host.create('Saci');
    const guest = await server.client();
    await guest.join(code, 'Bia');
    expect(await guest.refused('room:add-bot')).toBe('NOT_HOST');
    for (let i = 0; i < 4; i++) await host.ok('room:add-bot');
    expect(await host.refused('room:add-bot')).toBe('ROOM_FULL');
    const { players } = host.room!;
    for (const field of ['name', 'color', 'pawn', 'id'] as const) expect(new Set(players.map((player) => player[field])).size).toBe(6);
    expect(bots(host)).toHaveLength(4);
    expect(bots(host).every(({ ready, connected, removableAt }) => ready && connected && removableAt === null)).toBe(true);
    expect(await (await server.client()).ok<RoomPreview>('room:peek', { code })).toMatchObject({
      players: [{ isBot: false }, { isBot: false }, { isBot: true, connected: true }, { isBot: true }, { isBot: true }, { isBot: true }],
    });
  });

  it('cinco bots na mesma mesa são cinco jeitos de jogar, e outra sala traz outros', async () => {
    const names = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const host = await server.client();
      await host.create('Ana', { settings: settingsWith({ maxPlayers: 6 }) });
      for (let seat = 0; seat < 5; seat++) await host.ok('room:add-bot');
      expect(new Set(bots(host).map(({ name }) => styleOfBot(name).label)).size).toBe(5);
      for (const { name } of bots(host)) names.add(name);
    }
    // Com 32 mesas possíveis, seis iguais seriam uma em 33 milhões.
    expect(names.size).toBeGreaterThan(5);
  });

  it('sai como qualquer pessoa, e o lugar volta a ficar livre', async () => {
    const host = await server.client();
    const code = await host.create('Ana', { settings: settingsWith({ maxPlayers: 2 }) });
    await host.ok('room:add-bot');
    const guest = await server.client();
    expect(await guest.refused('room:join', { code, name: 'Bia' })).toBe('ROOM_FULL');
    await host.ok('player:kick', { playerId: bots(host)[0]!.id });
    await guest.join(code, 'Bia');
    expect(bots(host)).toHaveLength(0);
  });

  it('mudar as regras pede confirmação às pessoas, não aos bots; mudar só o ritmo não pede a ninguém', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    const guest = await server.client();
    await guest.join(code, 'Bia');
    await host.ok('room:add-bot');
    await guest.ok('player:update', { ready: true });
    await host.ok('room:settings', settingsWith({ botDelayMs: 2_000 }));
    expect(host.room!.players.map(({ ready }) => ready)).toEqual([false, true, true]);
    await host.ok('room:settings', settingsWith({ salary: 200_000 }));
    expect(host.room!.players.map(({ ready }) => ready)).toEqual([false, false, true]);
    expect(await host.refused('room:settings', { ...settingsWith(), botDelayMs: 0 })).toBe('INVALID_PAYLOAD');
  });

  it('no ritmo mais rápido conta a cena pela metade, mas dá o mesmo tempo para ler uma carta', () => {
    const sceneFor = (botDelayMs: number, ...events: object[]): number => {
      const room = { settings: { botDelayMs }, game: { auction: null }, sceneEndsAt: 0 } as unknown as Room;
      const before = steadyNow();
      new BotPlayer(cryptoRng, 1, () => Promise.resolve(), () => undefined).noteScene(room, events as GameEvent[]);
      return Math.round((room.sceneEndsAt - before) / 100) * 100;
    };
    const roll = { type: 'DICE_ROLLED', dice: [3, 4] };
    const walk = { type: 'PLAYER_MOVED', from: 38, to: 2, mode: 'FORWARD' };
    const card = { type: 'CARD_DRAWN' };
    expect(sceneFor(1_000, roll, walk)).toBe(2_000);
    expect(sceneFor(FAST_BOT_DELAY_MS, roll, walk)).toBe(1_000);
    expect(sceneFor(1_000, card)).toBe(4_500);
    expect(sceneFor(FAST_BOT_DELAY_MS, card)).toBe(4_500);
    // A primeira casa se vê com calma. As seguintes passam em um terço do tempo, até acontecer outra coisa.
    const house = (playerId: string) => [{ type: 'BUILT', playerId }, { type: 'MONEY', reason: 'BUILD', from: playerId, to: 'BANK' }];
    expect(sceneFor(1_000, ...house('a'))).toBe(600);
    expect(sceneFor(1_000, ...Array.from({ length: 10 }, () => house('a')).flat())).toBe(2_600);
    expect(sceneFor(1_000, ...house('a'), ...house('b'))).toBe(1_300);
  });

  it('nunca vira anfitrião, e a sala só de bots acaba', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    await host.ok('room:add-bot');
    const guest = await server.client();
    await guest.join(code, 'Bia');
    await host.ok('room:leave');
    await until(() => guest.room!.hostId === guest.playerId, 'troca de anfitrião');
    await guest.ok('room:leave');
    expect(server.roomIsSaved(code)).toBe(false);
  });
});

describe('partida com bots', () => {
  it.each([
    ['uma pessoa e dois bots, com leilão', 1, 2, settingsWith({ auctionOnDecline: true, salary: 50_000, hotelRentPercent: 200 })],
    ['duas pessoas e dois bots', 2, 2, settingsWith()],
  ])('%s: vai até o fim, com todos em sincronia e as contas certas', async (_name, humans, count, settings) => {
    const host = await server.client();
    const code = await host.create('Ana', { settings });
    const people = [host];
    for (const name of ['Bia'].slice(0, humans - 1)) {
      const client = await server.client();
      await client.join(code, name);
      people.push(client);
    }
    for (let i = 0; i < count; i++) await host.ok('room:add-bot');
    await host.ok('game:start');
    await until(() => people.every((client) => client.game !== null), 'início');

    await playUntil(people, () => host.game!.phase === 'GAME_OVER');
    await inSync(...people);
    expect(host.game!.phase).toBe('GAME_OVER');
    for (const client of people) expect(client.events).toEqual(host.events);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
    // Cada bot jogou de verdade: não foi só a vez deles passando.
    const movers = new Set(host.events.flatMap((event) => (event.type === 'DICE_ROLLED' ? [event.playerId] : [])));
    expect(movers.size).toBe(humans + count);

    await host.ok('room:rematch');
    expect(host.room!.players).toHaveLength(humans + count);
    expect(bots(host).every(({ ready }) => ready)).toBe(true);
  }, 240_000);

  it('ao recusar uma pessoa, o bot diz à mesa que foi por muito, e não diz o preço', async () => {
    const host = await tableWithBots(1, settingsWith({ startingTitles: 2 }));
    const [bot] = bots(host);
    const title = Object.keys(host.game!.properties).find((id) => host.game!.properties[id]!.ownerId === bot!.id)!;
    const side = (cash: number, propertyIds: string[] = []) => ({ cash, propertyIds, cardIds: [] });
    // Da primeira vez ele pode responder com uma contraproposta, que já diz o preço. Da segunda, só recusa.
    for (let round = 0; round < 2 && host.reactions.length === 0; round++) {
      await host.act({ type: 'PROPOSE_TRADE', toId: bot!.id, offer: side(10_000), request: side(0, [title]), acknowledgeMortgages: true });
      await until(() => !host.game!.trades.some(({ fromId }) => fromId === host.playerId), 'resposta do bot');
      for (const { id } of host.game!.trades) await host.act({ type: 'DECLINE_TRADE', tradeId: id });
      await pause(60);
    }
    expect(host.reactions).toEqual([`${bot!.id}:queroMais`]);
    // É fala, e não jogada: não fica no histórico nem no banco.
    expect(JSON.stringify(host.events)).not.toContain('queroMais');
    expect(JSON.stringify(server.savedGame())).not.toContain('queroMais');
  });

  it('nada do que chega diz a ordem das cartas nem o que é do bot no servidor', async () => {
    const host = await tableWithBots(2);
    const raw: string[] = [];
    host.socket.onAny((_event, ...args: unknown[]) => raw.push(JSON.stringify(args)));
    await playUntil([host], () => host.game!.turn > 12);
    const { decks } = server.savedGame();
    const text = raw.join('\n');
    expect(raw.length).toBeGreaterThan(20);
    for (const { draw } of Object.values(decks)) {
      expect(text).not.toContain(JSON.stringify(draw));
      expect(text).not.toContain(JSON.stringify(draw.slice(0, 3)).slice(1, -1));
    }
    expect(text).not.toMatch(/token|botOffers|botFailures/i);
  });

  it('ninguém entra no lugar de um bot', async () => {
    const host = await tableWithBots(1);
    const intruder = await server.client();
    const [bot] = bots(host);
    expect(await intruder.refused('room:resume', { code: host.room!.code, token: bot!.id })).not.toBe('ACEITO');
    expect(await host.refused('player:bot-takeover', { playerId: bot!.id })).toBe('NOT_ALLOWED');
    expect(await host.refused('player:remove-absent', { playerId: bot!.id })).toBe('NOT_ALLOWED');
  });

  it('para quando ninguém está olhando, e segue quando alguém volta, mesmo com o servidor religado', async () => {
    const host = await tableWithBots(3);
    const { token } = host;
    const { code } = host.room!;
    host.socket.disconnect();
    await until(() => server.connectedMembers() === 0, 'queda');
    await pause(60);
    const { version } = server.savedGame();
    await pause(150);
    expect(server.savedGame().version).toBe(version);

    await server.restart();
    const back = await server.client();
    await back.resume(code, token);
    const { turn } = back.game!;
    await playUntil([back], () => back.game!.turn > turn + 8);
    expect(back.game!.turn).toBeGreaterThan(turn + 8);
    expect(server.replayProblems()).toEqual([]);
  });

  it('uma gravação que falha não tira o bot do jogo', async () => {
    const host = await tableWithBots(3);
    for (let i = 0; i < 6; i++) {
      server.database.failNext('saveTransition');
      const { turn } = host.game!;
      await playUntil([host], () => host.game!.turn > turn + 1, i);
    }
    expect(host.game!.turn).toBeGreaterThan(6);
    expect(server.audit()).toEqual([]);
    expect(server.replayProblems()).toEqual([]);
  });

  it('quem sai deixa os bots sem jogo: o último de pé vence', async () => {
    const host = await tableWithBots(1);
    const [bot] = bots(host);
    await host.ok('room:leave');
    expect(server.savedGame()).toMatchObject({ phase: 'GAME_OVER', result: { winnerId: bot!.id } });
  });
});

describe('um bot no lugar de quem sumiu', () => {
  it('só depois do prazo, joga até a pessoa voltar, e o histórico conta', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [gone, ...rest] = seats as [TestClient, TestClient, TestClient];
    const [leader] = rest;
    const { token, playerId } = gone;
    expect(await leader!.refused('player:bot-takeover', { playerId })).toBe('NOT_ALLOWED');
    gone.socket.disconnect();
    await until(() => !seatOf(leader!, playerId).connected, 'queda');
    expect(await leader!.refused('player:bot-takeover', { playerId })).toBe('NOT_ALLOWED');
    await pause(GRACE_MS + 20);
    await leader!.ok('player:bot-takeover', { playerId });
    expect(seatOf(leader!, playerId)).toMatchObject({ playedByBot: true, connected: false, isBot: false });

    // A vez era de quem caiu: a mesa anda mesmo assim, e volta a andar na próxima vez dela.
    await playUntil(rest, () => leader!.events.filter((event) => event.type === 'TURN_STARTED' && event.playerId === playerId).length > 1);

    const back = await server.client();
    await back.resume(code, token);
    await until(() => !seatOf(leader!, playerId).playedByBot, 'devolução do lugar');
    await playUntil(rest, () => leader!.game!.currentPlayerId === playerId && leader!.game!.phase !== 'AUCTION');
    await inSync(back, ...rest);
    const { version } = leader!.game!;
    await pause(80);
    // Agora é a pessoa que decide.
    expect(leader!.game!.version).toBe(version);
    const control = leader!.events.filter((event) => event.type === 'BOT_CONTROL');
    expect(control).toMatchObject([{ playerId, isOn: true }, { playerId, isOn: false }]);
    expect(server.audit()).toEqual([]);
  });

  it('o relógio da partida, parado por quem caiu, volta a correr', async () => {
    const { seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ timeLimitMinutes: 30 }));
    const [gone, leader] = seats as [TestClient, TestClient];
    gone.socket.disconnect();
    await until(() => leader.game!.clock!.runningSince === null, 'relógio parado');
    await pause(GRACE_MS + 20);
    await leader.ok('player:bot-takeover', { playerId: gone.playerId });
    await until(() => leader.game!.clock!.runningSince !== null, 'relógio de volta');
  });

  it('continua valendo depois de religar o servidor, e ainda dá para seguir sem a pessoa', async () => {
    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const [gone, leader] = seats as [TestClient, TestClient];
    gone.socket.disconnect();
    await until(() => !seatOf(leader, gone.playerId).connected, 'queda');
    await pause(GRACE_MS + 20);
    await leader.ok('player:bot-takeover', { playerId: gone.playerId });
    await server.restart();
    const back = await server.client();
    await back.resume(code, leader.token);
    expect(seatOf(back, gone.playerId).playedByBot).toBe(true);
    await pause(GRACE_MS + 20);
    await back.ok('player:remove-absent', { playerId: gone.playerId });
    await until(() => back.game!.players[gone.playerId]!.status === 'ABANDONED', 'saída');
  });
});

describe('ritmo no meio da partida', () => {
  it('quem hospeda acelera os bots, sem parar a partida nem pedir confirmação; os outros não', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    const guest = await server.client();
    await guest.join(code, 'Bia');
    await host.ok('room:add-bot');
    await guest.ok('player:update', { ready: true });
    await host.ok('room:bot-pace', { botDelayMs: 2_000 });
    expect(host.room!.players.map(({ ready }) => ready)).toEqual([false, true, true]);
    await host.ok('game:start');
    await until(() => host.game !== null, 'início');

    expect(await guest.refused('room:bot-pace', { botDelayMs: FAST_BOT_DELAY_MS })).toBe('NOT_HOST');
    expect(await host.refused('room:bot-pace', { botDelayMs: 1 })).toBe('INVALID_PAYLOAD');
    await host.ok('room:bot-pace', { botDelayMs: FAST_BOT_DELAY_MS });
    await until(() => guest.room!.settings.botDelayMs === FAST_BOT_DELAY_MS, 'ritmo novo na tela do convidado');
    expect(host.room!.status).toBe('PLAYING');
    // Vale também depois de um reinício do servidor.
    await server.restart();
    const back = await server.client();
    expect((await back.resume(code, host.token)).room.settings.botDelayMs).toBe(FAST_BOT_DELAY_MS);
  });
});

describe('quando só restam bots', () => {
  it('quem faliu pede o fim, e a mesa acaba por acordo com o resultado contado', async () => {
    // Dados sempre iguais: ao acaso, às vezes um bot quebraria antes, e a partida acabaria sozinha.
    const luck = seededRng(8);
    server.dice.rng.int = (maxExclusive) => luck.int(maxExclusive);
    const host = await tableWithBots(2, settingsWith({ startingCash: 500_000, salary: 50_000 }));
    expect(await host.refused('game:end-bots')).toBe('NOT_ALLOWED');
    // Com o menor salário e sem comprar nada, o dinheiro acaba. Na primeira conta que não puder pagar, a pessoa desiste.
    await playUntil([host], () => host.me.status !== 'ACTIVE', 5, (action) =>
      action.type === 'BUY' ? { type: 'DECLINE_PURCHASE' } : host.game!.phase === 'DEBT_RESOLUTION' ? { type: 'DECLARE_BANKRUPTCY' } : action,
    );
    expect(host.me.status).toBe('BANKRUPT');
    await host.ok('game:end-bots');
    // Pedir duas vezes não é erro: a proposta já está na mesa.
    await host.send('game:end-bots', undefined);
    await until(() => host.game!.phase === 'GAME_OVER', 'fim por acordo');
    // O pedido entra na partida como qualquer jogada: o replay chega ao mesmo fim.
    const replay = replaySchema.parse(await host.ok('game:replay'));
    expect([...playReplay(replay)].at(-1)!.state.result).toEqual(host.game!.result);
    expect(await host.refused('game:end-bots')).toBe('NOT_ALLOWED');
  });
});

describe('nível dos bots', () => {
  it('quem hospeda escolhe no lobby, sem pedir confirmação de novo, e a mesa toda fica sabendo', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    const guest = await server.client();
    await guest.join(code, 'Bia');
    await host.ok('room:add-bot');
    await guest.ok('player:update', { ready: true });
    expect(guest.room!.settings.botLevel).toBe('SHARP');
    expect(await guest.refused('room:bot-level', { botLevel: 'CALM' })).toBe('NOT_HOST');
    expect(await host.refused('room:bot-level', { botLevel: 'BOBO' })).toBe('INVALID_PAYLOAD');
    await host.ok('room:bot-level', { botLevel: 'CALM' });
    await until(() => guest.room!.settings.botLevel === 'CALM', 'nível novo na tela do convidado');
    expect(host.room!.players.map(({ ready }) => ready)).toEqual([false, true, true]);
  });

  it('com duas pessoas à mesa, ninguém amansa os bots no meio da partida', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    const guest = await server.client();
    await guest.join(code, 'Bia');
    await host.ok('room:add-bot');
    await guest.ok('player:update', { ready: true });
    await host.ok('game:start');
    await until(() => host.game !== null, 'início');
    expect(await host.refused('room:bot-level', { botLevel: 'CALM' })).toBe('NOT_ALLOWED');
    // Se a outra pessoa sai, sobra um só, e a escolha não prejudica ninguém.
    await guest.ok('room:leave');
    await host.ok('room:bot-level', { botLevel: 'CALM' });
  });

  it('quem joga sozinho muda no meio da partida, e vale depois de o servidor reiniciar', async () => {
    const host = await server.client();
    const code = await host.create('Ana');
    await host.ok('room:add-bot');
    await host.ok('game:start');
    await until(() => host.game !== null, 'início');
    await host.ok('room:bot-level', { botLevel: 'CALM' });
    await until(() => host.room!.settings.botLevel === 'CALM', 'nível novo');
    await server.restart();
    const back = await server.client();
    expect((await back.resume(code, host.token)).room.settings.botLevel).toBe('CALM');
  });
});
