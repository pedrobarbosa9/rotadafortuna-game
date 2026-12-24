import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    testTimeout: 30_000,
    // O padrão ocupa todas as threads menos uma: o computador esquenta, e quem o estiver usando sente.
    maxWorkers: '75%',
  },
});
