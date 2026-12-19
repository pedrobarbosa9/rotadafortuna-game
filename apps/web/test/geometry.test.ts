import { describe, expect, it } from 'vitest';
import { cellOf, pawnSpot } from '../src/features/board/geometry';

const POSITIONS = [...Array(40).keys()];

describe('geometria do tabuleiro', () => {
  it('distribui as 40 casas no perímetro, sem repetir', () => {
    const cells = POSITIONS.map(cellOf);
    expect(new Set(cells.map(({ row, column }) => `${row}:${column}`)).size).toBe(40);
    for (const { row, column } of cells) {
      expect([row, column].some((track) => track === 1 || track === 11)).toBe(true);
    }
  });

  it('segue o sentido horário, sempre de vizinha em vizinha', () => {
    for (const position of POSITIONS) {
      const a = cellOf(position);
      const b = cellOf((position + 1) % 40);
      expect(Math.abs(a.row - b.row) + Math.abs(a.column - b.column)).toBe(1);
    }
    expect(cellOf(0)).toMatchObject({ row: 1, column: 1 });
    expect(cellOf(10)).toMatchObject({ row: 1, column: 11 });
    expect(cellOf(20)).toMatchObject({ row: 11, column: 11 });
    expect(cellOf(30)).toMatchObject({ row: 11, column: 1 });
  });

  it('separa os peões que dividem uma casa, dentro da mesa', () => {
    for (const position of POSITIONS) {
      for (const jailed of position === 10 ? [false, true] : [false]) {
        for (let count = 1; count <= 6; count++) {
          const spots = Array.from({ length: count }, (_, i) => pawnSpot(position, i, count, jailed));
          for (const [i, spot] of spots.entries()) {
            expect(spot.x).toBeGreaterThan(0);
            expect(spot.x).toBeLessThan(100);
            expect(spot.y).toBeGreaterThan(0);
            expect(spot.y).toBeLessThan(100);
            for (const other of spots.slice(i + 1)) {
              const distance = Math.hypot(spot.x - other.x, spot.y - other.y);
              expect(distance, `casa ${position}, ${count} peões`).toBeGreaterThan(spot.size * 0.6);
            }
          }
        }
      }
    }
  });
});
