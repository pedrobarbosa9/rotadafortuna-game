import { OfferMemory, type BotMove } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BotPlayer } from '../src/game/botPlayer';
import type { Room } from '../src/rooms/room';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('um título que o bot já ouviu "não" volta a interessar quando o dono põe a placa', async () => {
  const game = new TestGame({ players: 3 }).give('a', 'barra').give('b', 'pelourinho');
  const asked: BotMove = {
    playerId: 'b',
    action: { type: 'PROPOSE_TRADE', toId: 'a', offer: { cash: 10_000, propertyIds: [], cardIds: [] }, request: { cash: 0, propertyIds: ['barra'], cardIds: [] }, acknowledgeMortgages: true },
  };
  const botOffers = new OfferMemory();
  botOffers.note(1, asked);
  // Só o que o BotPlayer lê de uma sala.
  const room = {
    ...{ settings: { botDelayMs: 500 }, game: game.state, status: 'PLAYING', connected: ['a'], isDiscarded: false },
    ...{ sceneEndsAt: 0, streak: null, botFailures: 0, botTimer: null, botOffers },
    ...{ isPlayedByBot: (id: string) => id === 'b', findMember: () => undefined, queue: { run: (job: () => unknown) => job() } },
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

  game.act('a', { type: 'SET_FOR_SALE', propertyId: 'barra', isOn: true });
  bot.noteScene(room, game.lastEvents);
  game.roll('a', 4, 6).act('a', { type: 'END_TURN' });
  room.game = game.state;
  bot.schedule(room);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(played.at(-1)).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'a', request: { propertyIds: ['barra'] } });
});
