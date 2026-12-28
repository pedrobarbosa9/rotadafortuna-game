import { PLAYER_COLORS } from '@rota/shared';
import { expect, it } from 'vitest';
import { COLOR_NAMES, PLAYER_HEX } from '../src/components/art/palette';

type Triple = [number, number, number];

const linear = (hex: string): Triple =>
  [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Triple;

/** No espaço OKLab, a distância entre dois pontos acompanha a diferença que se vê. */
function perceived(hex: string): Triple {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const distance = (a: string, b: string): number => Math.hypot(...perceived(a).map((value, i) => value - perceived(b)[i]!));

function contrast(a: string, b: string): number {
  const [high, low] = [a, b]
    .map(linear)
    .map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b)
    .sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

it('nenhuma cor de jogador se confunde com outra', () => {
  const pairs = PLAYER_COLORS.flatMap((a, i) => PLAYER_COLORS.slice(i + 1).map((b) => ({ pair: `${a} e ${b}`, apart: distance(PLAYER_HEX[a], PLAYER_HEX[b]) })));
  expect(pairs.filter(({ apart }) => apart < 0.12)).toEqual([]);
  expect(new Set(Object.values(COLOR_NAMES)).size).toBe(PLAYER_COLORS.length);
});

// 3 é o mínimo do WCAG para desenhos.
it('os pontos dos dados e o contorno dos peões, em tinta, se leem sobre qualquer uma', () => {
  expect(PLAYER_COLORS.filter((color) => contrast(PLAYER_HEX[color], '#14213d') < 3)).toEqual([]);
});
