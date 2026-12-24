import type { Money, PlayerId } from '@rota/shared';
import type { WorthLines } from '../../services/store';

/** Passos de grade que se leem sem conta, em milhares. */
const STEPS = [20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000].map((thousands) => thousands * 1_000);

export interface WorthScale {
  base: Money;
  top: Money;
  /** Linhas de apoio acima da base: no máximo três, em valores redondos. */
  ticks: Money[];
}

/**
 * De onde a onde vai o gráfico. Parte do zero quando alguém chegou a zero ou perto disso. Em uma partida curta todos
 * estão perto do dinheiro inicial, e do zero as linhas se amontoariam no topo: aí a base sobe, e aparece escrita.
 */
export function worthScale(worth: WorthLines): WorthScale {
  const values = Object.values(worth)
    .flat()
    .map((value) => value ?? 0);
  const highest = values.reduce((a, b) => Math.max(a, b), 1);
  const lowest = values.reduce((a, b) => Math.min(a, b), highest);
  const stepFor = (range: Money): Money => STEPS.find((step) => range / step < 4) ?? range;
  const near = stepFor(highest - lowest);
  const base = lowest > highest / 2 ? Math.floor(lowest / near) * near : 0;
  const step = stepFor(highest - base);
  const ticks = Array.from({ length: Math.floor((highest - base) / step) }, (_, i) => base + (i + 1) * step);
  // Uma folga acima da linha mais alta, para o traço não encostar na borda.
  return { base, top: base + (highest - base) * 1.06 + 1, ticks };
}

/** A posição em que alguém saiu da partida. Null para quem foi até o fim. */
export function exitOf(line: readonly (Money | null)[]): number | null {
  return line.at(-1) === null ? line.length - 1 : null;
}

/** O patrimônio de alguém em uma posição. Null a partir da saída. */
export function worthAt(worth: WorthLines, playerId: PlayerId, position: number): Money | null {
  return worth[playerId]?.[position] ?? null;
}

/** A distância do topo, em uma área de `height`. */
export const heightOf = (value: Money, { base, top }: WorthScale, height: number): number => height - ((value - base) / (top - base)) * height;

/**
 * O traço de uma pessoa em uma área de `width` por `height`: o de quem sai desce até zero. Repetidos no meio de uma reta
 * não mudam o desenho.
 */
export function worthPath(line: readonly (Money | null)[], last: number, scale: WorthScale, width: number, height: number): string {
  const point = (value: Money | null, i: number): string => `${round((i / Math.max(last, 1)) * width)} ${round(heightOf(value ?? 0, scale, height))}`;
  return line
    .flatMap((value, i) => (i > 0 && i < line.length - 1 && line[i - 1] === value && line[i + 1] === value ? [] : [point(value, i)]))
    .map((at, i) => `${i === 0 ? 'M' : 'L'}${at}`)
    .join('');
}

/** Andares para marcas numa mesma linha: a que ficaria sobre a anterior sobe um. `places` vem da esquerda para a direita. */
export function stagger(places: readonly number[], gap: number): number[] {
  const floors: number[] = [];
  places.forEach((place, i) => floors.push(i > 0 && place - places[i - 1]! < gap ? floors[i - 1]! + 1 : 0));
  return floors;
}

const round = (value: number): number => Math.round(value * 10) / 10;

/** Alturas para marcas de `size` que não se cubram, o mais perto possível de onde cada linha acaba. */
export function spread(wanted: readonly number[], size: number, height: number): number[] {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a]! - wanted[b]!);
  const placed = [...wanted];
  let floor = 0;
  for (const i of order) {
    placed[i] = Math.max(placed[i]!, floor);
    floor = placed[i]! + size;
  }
  // O que passou do fim empurra os de cima de volta.
  let ceiling = height - size;
  for (const i of order.reverse()) {
    placed[i] = Math.min(placed[i]!, ceiling);
    ceiling = placed[i]! - size;
  }
  return placed;
}
