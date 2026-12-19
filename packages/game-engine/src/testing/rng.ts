import type { Rng } from '../core/rng';

/** Gerador determinístico (mulberry32) para simulações reproduzíveis. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    int(maxExclusive) {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * maxExclusive);
    },
  };
}

/** Devolve os dados informados, em ordem. Falha se o teste rolar mais do que previu. */
export function diceRng(...faces: number[]): Rng {
  const queue = [...faces];
  return {
    int(maxExclusive) {
      const face = queue.shift();
      if (face === undefined) throw new Error('O teste não previu esta rolagem.');
      if (maxExclusive !== 6) throw new Error(`Sorteio inesperado de 0 a ${maxExclusive - 1}.`);
      return face - 1;
    },
  };
}
