import { OfferMemory, type BotMove } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BotPlayer } from '../src/game/botPlayer';
import type { Room } from '../src/rooms/room';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** O bot "b" joga a vez dele, em uma sala com só o que o BotPlayer lê. Devolve a última jogada. */
async function turnOfB(game: TestGame, botOffers: OfferMemory, { bots = ['b'], before }: { bots?: string[]; before?: () => void } = {}): Promise<BotMove['action']> {
  const room = {
    ...{ settings: { botDelayMs: 500 }, game: game.state, status: 'PLAYING', connected: ['a'], isDiscarded: false },
    ...{ sceneEndsAt: 0, streak: null, botFailures: 0, botTimer: null, botOffers },
    ...{ isPlayedByBot: (id: string) => bots.includes(id), findMember: () => undefined, queue: { run: (job: () => unknown) => job() } },
  } as unknown as Room;
  const played: BotMove['action'][] = [];
  const bot = new BotPlayer({ int: () => 0 }, 1, (_room, move) => {
    played.push(move.action);
    game.act(move.playerId, move.action, 4, 6);
    room.game = game.state;
    bot.noteScene(room, game.lastEvents);
    // Basta ver o que ele faz na vez dele.
    if (move.action.type === 'PROPOSE_TRADE' || move.action.type === 'END_TURN') room.status = 'FINISHED';
    return Promise.resolve();
  }, () => undefined);

  if (before) {
    before();
    bot.noteScene(room, game.lastEvents);
  }
  game.roll('a', 4, 6).act('a', { type: 'END_TURN' });
  room.game = game.state;
  bot.schedule(room);
  await vi.advanceTimersByTimeAsync(30_000);
  return played.at(-1)!;
}

const askFor = (playerId: string, propertyId: string): BotMove => ({
  playerId,
  action: { type: 'PROPOSE_TRADE', toId: 'a', offer: { cash: 10_000, propertyIds: [], cardIds: [] }, request: { cash: 0, propertyIds: [propertyId], cardIds: [] }, acknowledgeMortgages: true },
});

it('um título que o bot já ouviu "não" volta a interessar quando o dono põe a placa', async () => {
  const game = new TestGame({ players: 3 }).give('a', 'barra').give('b', 'pelourinho');
  const botOffers = new OfferMemory();
  botOffers.note(1, askFor('b', 'barra'));
  const last = await turnOfB(game, botOffers, { before: () => game.act('a', { type: 'SET_FOR_SALE', propertyId: 'barra', isOn: true }) });
  expect(last).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'a', request: { propertyIds: ['barra'] } });
});

it('depois da proposta de um bot, os outros dão sossego à pessoa, e bots negociam entre si sem esperar', async () => {
  const table = (): TestGame => new TestGame({ players: 3 }).give('a', 'barra', 'urca').give('b', 'pelourinho', 'rio-vermelho');
  const wanted = { type: 'PROPOSE_TRADE', toId: 'a', request: { propertyIds: ['barra'] } };
  expect(await turnOfB(table(), new OfferMemory())).toMatchObject(wanted);
  const heardFromC = (): OfferMemory => {
    const memory = new OfferMemory();
    memory.note(1, askFor('c', 'urca'));
    return memory;
  };
  expect(await turnOfB(table(), heardFromC())).toEqual({ type: 'END_TURN' });
  expect(await turnOfB(table(), heardFromC(), { bots: ['a', 'b'] })).toMatchObject(wanted);
});
