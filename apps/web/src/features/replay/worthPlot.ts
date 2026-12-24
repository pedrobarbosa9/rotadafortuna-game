import type { Money, PlayerId } from '@rota/shared';
import type { WorthLines } from '../../services/store';

/** Passos de grade que se leem sem conta, em milhares. */
const STEPS = [100, 200, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000].map((thousands) => thousands * 1_000);

/** O topo do gráfico e as linhas de apoio: no máximo três, em valores redondos. */
export function worthScale(worth: WorthLines): { top: Money; ticks: Money[] } {
  const highest = Math.max(1, ...Object.values(worth).map((line) => line.reduce((a, b) => Math.max(a, b), 0)));
  const step = STEPS.find((candidate) => highest / candidate < 4) ?? highest;
  const ticks = Array.from({ length: Math.floor(highest / step) }, (_, i) => (i + 1) * step);
  // Uma folga acima da linha mais alta, para o traço não encostar na borda.
  return { top: highest * 1.06, ticks };
}

/** A posição em que alguém saiu da partida, onde a lista dela acaba em zero. Null para quem foi até o fim. */
export function exitOf(line: readonly Money[]): number | null {
  return line.at(-1) === 0 ? line.length - 1 : null;
}

/** O patrimônio de alguém em uma posição. Null a partir da saída. */
export function worthAt(worth: WorthLines, playerId: PlayerId, position: number): Money | null {
  const line = worth[playerId] ?? [];
  return position === exitOf(line) ? null : (line[position] ?? null);
}

/** O traço de uma pessoa em uma área de `width` por `height`. Repetidos no meio de uma reta não mudam o desenho. */
export function worthPath(line: readonly Money[], last: number, top: Money, width: number, height: number): string {
  const point = (value: Money, i: number): string => `${round((i / Math.max(last, 1)) * width)} ${round(height - (value / top) * height)}`;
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
