import { describe, expect, it } from 'vitest';
import { hourOf } from '../src/features/board/hour';

describe('a hora do cenário', () => {
  it('passa com as rodadas, e não com os turnos: com mais gente, dura mais turnos', () => {
    const hours = (seats: number): string[] => Array.from({ length: 19 }, (_, round) => hourOf(round * seats + 1, seats));
    const day = [...Array(9).fill('dia'), ...Array(4).fill('tarde'), ...Array(6).fill('noite')];
    expect(hours(2)).toEqual(day);
    expect(hours(6)).toEqual(day);
    // A rodada inteira tem a mesma hora.
    expect(hourOf(9 * 4, 4)).toBe('dia');
    expect(hourOf(9 * 4 + 1, 4)).toBe('tarde');
  });

  it('depois da noite, o dia volta', () => {
    expect(hourOf(19 * 3, 3)).toBe('noite');
    expect(hourOf(19 * 3 + 1, 3)).toBe('dia');
    expect(hourOf(0, 2)).toBe('dia');
  });
});
