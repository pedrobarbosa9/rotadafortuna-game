import { expect } from 'vitest';
import { RuleError, type RuleCode } from '../src';

export const CASH = 1_500_000;
export const SALARY = 100_000;

/** Espera uma recusa de regra com o código informado. */
export function expectRule(code: RuleCode, run: () => unknown): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RuleError);
    expect((error as RuleError).code).toBe(code);
    return;
  }
  expect.fail(`Esperava a recusa ${code}, mas a ação foi aceita.`);
}
