import { TestGame } from '@rota/game-engine/testing';
import type { GameActionType } from '@rota/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BotPlayer } from '../src/game/botPlayer';
import type { Room } from '../src/rooms/room';
import { steadyNow } from '../src/services/steadyClock';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const DELAY_MS = 1_500;

/** Um bot rico que acabou de completar um grupo, na vez dele: o que fez no turno, e quando. */
async function watchBot(): Promise<{ type: GameActionType; at: number }[]> {
  const played: { type: GameActionType; at: number }[] = [];
  const game = new TestGame().giveGroup('b', 'belem').setCash('b', 3_000_000);
  game.roll('a', 1, 3).act('a', { type: 'DECLINE_PURCHASE' }).act('a', { type: 'END_TURN' });
  // Só o que o BotPlayer lê de uma sala.
  const room = {
    ...{ settings: { botDelayMs: DELAY_MS }, game: game.state, status: 'PLAYING', connected: ['a'], isDiscarded: false },
    ...{ sceneEndsAt: 0, streak: null, botFailures: 0, botTimer: null, botOffers: { mayOffer: () => false, note: () => undefined } },
    ...{ isPlayedByBot: (id: string) => id === 'b', findMember: () => undefined, queue: { run: (job: () => unknown) => job() } },
  } as unknown as Room;
  const bot = new BotPlayer({ int: () => 0 }, 1, (_room, { playerId, action }) => {
    played.push({ type: action.type, at: steadyNow() });
    game.act(playerId, action, 1, 2);
    room.game = game.state;
    bot.noteScene(room, game.lastEvents);
    if (action.type === 'END_TURN') room.status = 'FINISHED';
    return Promise.resolve();
  }, () => undefined);
  bot.schedule(room);
  await vi.advanceTimersByTimeAsync(60_000);
  return played;
}

it('o bot constrói um grupo inteiro sem fazer a mesa esperar a pausa cheia a cada casa', async () => {
  const played = await watchBot();
  const builds = played.filter(({ type }) => type === 'BUILD');
  const gaps = builds.slice(1).map(({ at }, index) => at - builds[index]!.at);
  expect(builds).toHaveLength(10);
  // Da primeira à segunda ainda corre a cena inteira da primeira. Daí em diante, menos de meio segundo.
  expect(gaps[0]).toBeLessThan(1_000);
  expect(Math.max(...gaps.slice(1))).toBeLessThan(500);
  // Eram 21 segundos.
  expect(builds.at(-1)!.at - builds[0]!.at).toBeLessThan(5_000);
});

it('depois da última casa, o próximo assunto espera a pausa de sempre', async () => {
  const played = await watchBot();
  const [last, next] = played.slice(-2);
  expect(last!.type).toBe('BUILD');
  expect(next!.type).toBe('END_TURN');
  expect(next!.at - last!.at).toBeGreaterThan(DELAY_MS);
});
