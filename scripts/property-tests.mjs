/**
 * As propriedades do mecanismo com mais casos do que o `npm test` experimenta.
 * Uso: npm run test:property -- --num-runs 5000 [--seed 123]
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = resolve(import.meta.dirname, '..');
const { values } = parseArgs({ options: { 'num-runs': { type: 'string', default: '5000' }, seed: { type: 'string' } } });

const isWhole = (text) => /^-?\d+$/.test(text);
if (!isWhole(values['num-runs']) || Number(values['num-runs']) < 1) {
  console.error('--num-runs é um número inteiro maior que zero.');
  process.exit(1);
}
if (values.seed !== undefined && !isWhole(values.seed)) {
  console.error('--seed é o número que a falha mostrou.');
  process.exit(1);
}

const { status } = spawnSync(
  process.execPath,
  [resolve(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', 'packages/game-engine/test/propertyBased.test.ts'],
  {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, PROPERTY_RUNS: values['num-runs'], ...(values.seed ? { PROPERTY_SEED: values.seed } : {}) },
  },
);
process.exit(status ?? 1);
