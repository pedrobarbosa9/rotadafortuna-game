import { expect, it } from 'vitest';
import { botHint, botLabel, botTitle } from '../src/features/players/botText';

it('o nível tranquilo aparece no nome e é explicado; o esperto fica como sempre', () => {
  expect(botLabel('Saci', 'SHARP')).toBe('Bot que arrisca');
  expect(botLabel('Saci', 'CALM')).toBe('Bot tranquilo');
  expect(botTitle('Saci', 'SHARP')).toBe('Bot que arrisca.');
  expect(botTitle('Saci', 'CALM')).toBe('Bot tranquilo que arrisca.');
  expect(botHint('Saci', 'SHARP')).not.toContain('tranquilo');
  expect(botHint('Saci', 'CALM')).toMatch(/fica com pouco dinheiro.*deixa passar metade das compras.*Sabe só o que está à vista de todos\.$/);
});
