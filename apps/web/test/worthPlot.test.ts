import { describe, expect, it } from 'vitest';
import { exitOf, spread, stagger, worthAt, worthPath, worthScale } from '../src/features/replay/worthPlot';

describe('gráfico do patrimônio', () => {
  it('marca de uma a três linhas redondas, sempre abaixo do topo', () => {
    for (const highest of [1, 90_000, 400_000, 1_500_000, 3_999_999, 4_000_000, 27_350_000, 180_000_000]) {
      const { top, ticks } = worthScale({ a: [0, highest], b: [highest / 2] });
      expect(top).toBeGreaterThan(highest);
      expect(ticks.length, String(highest)).toBeLessThanOrEqual(3);
      expect(ticks.length, String(highest)).toBeGreaterThanOrEqual(highest >= 100_000 ? 1 : 0);
      for (const tick of ticks) expect(tick % 100_000).toBe(0);
    }
  });

  it('o traço vai da esquerda à direita, com o zero embaixo, e não repete pontos parados', () => {
    expect(worthPath([0, 50, 100], 2, 100, 1_000, 80)).toBe('M0 80L500 40L1000 0');
    expect(worthPath([50, 50, 50, 50, 100], 4, 100, 1_000, 80)).toBe('M0 40L750 40L1000 0');
    // Quem saiu no meio para no meio.
    expect(worthPath([100, 0], 4, 100, 1_000, 80)).toBe('M0 0L250 80');
    expect(worthPath([100], 0, 100, 1_000, 80)).toBe('M0 0');
  });

  it('diz o valor de cada jogada, e nada a partir da saída, mesmo na última jogada', () => {
    const worth = { a: [10, 0], b: [10, 0, 5] };
    expect([0, 1, 2].map((position) => worthAt(worth, 'a', position))).toEqual([10, null, null]);
    // Zerar e continuar na partida não é sair.
    expect([0, 1, 2].map((position) => worthAt(worth, 'b', position))).toEqual([10, 0, 5]);
    expect(worthAt(worth, 'z', 0)).toBeNull();
    expect([exitOf(worth.a), exitOf(worth.b)]).toEqual([1, null]);
  });

  it('empilha quem saiu quase junto', () => {
    expect(stagger([0.1, 0.5, 0.9], 0.06)).toEqual([0, 0, 0]);
    expect(stagger([0.5, 0.52, 0.55, 0.9], 0.06)).toEqual([0, 1, 2, 0]);
  });

  it('afasta os peões que se cobririam, sem sair da área nem trocar a ordem', () => {
    expect(spread([0, 50], 20, 100)).toEqual([0, 50]);
    expect(spread([50, 52, 48], 20, 160)).toEqual([68, 88, 48]);
    for (const wanted of [[78, 78, 78, 78], [-10, -10, 5], [0, 78, 79, 80, 40, 41]]) {
      const placed = spread(wanted, 20, 160);
      const sorted = [...placed].sort((a, b) => a - b);
      expect(sorted[0]).toBeGreaterThanOrEqual(0);
      expect(sorted.at(-1)! + 20).toBeLessThanOrEqual(160);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(20);
      const byWish = wanted.map((_, i) => i).sort((a, b) => wanted[a]! - wanted[b]!);
      for (let i = 1; i < byWish.length; i++) expect(placed[byWish[i]!]!).toBeGreaterThan(placed[byWish[i - 1]!]!);
    }
  });
});
