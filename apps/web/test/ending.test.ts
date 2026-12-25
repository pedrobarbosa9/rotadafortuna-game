import { TestGame } from '@rota/game-engine/testing';
import type { RoomPlayerView } from '@rota/shared';
import { expect, it } from 'vitest';
import { onlyBotsRemain } from '../src/features/ending/ending';

const seats = (bots: string[]): RoomPlayerView[] =>
  ['a', 'b', 'c'].map((id) => ({ id, isBot: bots.includes(id), playedByBot: !bots.includes(id) }) as RoomPlayerView);

it('só restam bots quando ninguém mais joga, e um bot no lugar de alguém não conta', () => {
  const game = new TestGame({ players: 3 });
  expect(onlyBotsRemain(game.state, 'a', seats(['b', 'c']))).toBe(false);
  game.system({ type: 'ABANDON', playerId: 'a' });
  expect(onlyBotsRemain(game.state, 'a', seats(['b', 'c']))).toBe(true);
  expect(onlyBotsRemain(game.state, 'a', seats(['b']))).toBe(false);
  // Quem só assiste não tem lugar na partida, e não decide por ela.
  expect(onlyBotsRemain(game.state, 'visita', seats(['b', 'c']))).toBe(false);
});
