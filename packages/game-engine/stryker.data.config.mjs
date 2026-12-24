import rules from './stryker.config.mjs';

/**
 * O mesmo para src/data, com uma exigência menor: ali quase tudo é tabela, e o que protege uma tabela são os testes que
 * a conferem com o livro e com o texto das cartas. O Stryker não troca números.
 * Uso: npm run test:mutation:data
 */
export default {
  ...rules,
  mutate: ['src/data/**/*.ts'],
  thresholds: { high: 75, low: 60, break: 50 },
  incrementalFile: 'reports/mutation-data/incremental.json',
  htmlReporter: { fileName: 'reports/mutation-data/index.html' },
  jsonReporter: { fileName: 'reports/mutation-data/resultado.json' },
};
