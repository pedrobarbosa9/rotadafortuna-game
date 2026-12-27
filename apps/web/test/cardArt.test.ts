import { CARDS } from '@rota/game-engine';
import { expect, it } from 'vitest';
import { CARD_ART } from '../src/features/stage/cardArt';

it('cada carta tem um desenho, e nenhum se repete', () => {
  expect(Object.keys(CARD_ART).sort()).toEqual(CARDS.map(({ id }) => id).sort());
  expect(new Set(Object.values(CARD_ART)).size).toBe(CARDS.length);
});
