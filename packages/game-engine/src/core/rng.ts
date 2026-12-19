/** Fonte de aleatoriedade injetada. O servidor usa crypto; os testes usam sequências fixas. */
export interface Rng {
  /** Inteiro uniforme em [0, maxExclusive). */
  int(maxExclusive: number): number;
}

export function rollDie(rng: Rng): number {
  return rng.int(6) + 1;
}

/** Fisher-Yates, sem alterar a lista recebida. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
