import type { RoomPlayerView } from '@rota/shared';
import { expect, it } from 'vitest';
import { scoreOf, winsText } from '../src/features/endgame/score';

const seat = (id: string, wins: number): RoomPlayerView => ({ id, wins }) as RoomPlayerView;

it('o placar aparece da segunda partida em diante, com quem venceu mais primeiro', () => {
  expect(scoreOf([seat('a', 0), seat('b', 1)])).toBeNull();
  expect(scoreOf([seat('a', 0), seat('b', 1), seat('c', 2)])!.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
  expect([1, 2].map(winsText)).toEqual(['1 vitória', '2 vitórias']);
});
