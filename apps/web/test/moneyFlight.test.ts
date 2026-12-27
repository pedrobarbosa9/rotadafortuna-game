import { expect, it } from 'vitest';
import { notesFor } from '../src/features/players/moneyFlight';

it('quanto maior o valor, mais cédulas, sem passar de cinco', () => {
  expect([1_000, 25_000, 49_000, 50_000, 100_000, 200_000, 400_000, 2_000_000].map(notesFor)).toEqual([1, 1, 1, 2, 3, 4, 5, 5]);
});
