import { availableParallelism } from 'node:os';

/**
 * Testes de mutação: o Stryker estraga uma linha por vez e vê se algum teste percebe.
 * Uso: npm run test:mutation [-- --mutate src/rules/jail.ts]
 */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.mutation.config.ts' },
  plugins: ['@stryker-mutator/vitest-runner'],
  coverageAnalysis: 'perTest',
  // São minutos com o processador no máximo: metade dele basta.
  concurrency: Math.max(1, Math.floor(availableParallelism() / 2)),
  mutate: ['src/rules/**/*.ts'],
  // Quase todo texto aqui é um nome fechado, que o compilador já confere, ou uma mensagem, que quem revisa é gente.
  mutator: { excludedMutations: ['StringLiteral'] },
  thresholds: { high: 85, low: 75, break: 70 },
  // Com --incremental, só refaz o que mudou desde a última rodada.
  incrementalFile: 'reports/mutation/incremental.json',
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  jsonReporter: { fileName: 'reports/mutation/resultado.json' },
  clearTextReporter: { allowColor: false, logTests: false, reportTests: false },
  tempDirName: '.stryker-tmp',
};
