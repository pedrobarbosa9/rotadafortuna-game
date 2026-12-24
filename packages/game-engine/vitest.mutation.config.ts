import { defineConfig } from 'vitest/config';

/**
 * Os testes que o Stryker repete para cada mutante. Os de partidas inteiras (juiz, simulação, propriedades) ficam de
 * fora: levam dezenas de segundos, e aqui seriam repetidos milhares de vezes. O que se mede é se os testes de cada
 * regra, sozinhos, percebem a regra quebrada.
 */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/propertyBased.test.ts', 'test/replay.test.ts', 'test/referee*.test.ts', 'test/simulation.test.ts'],
    testTimeout: 30_000,
  },
});
