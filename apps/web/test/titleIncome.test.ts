import type { GameEvent, MoneyReason } from '@rota/shared';
import { expect, it } from 'vitest';
import { topTitles } from '../src/features/endgame/titleIncome';

let seq = 0;
const paid = (to: string, amount: number, propertyId?: string, reason: MoneyReason = 'RENT'): GameEvent => ({
  type: 'MONEY', from: 'x', to, amount, reason, ...(propertyId ? { propertyId } : {}), seq: ++seq, at: 0,
});

it('soma os aluguéis de cada título, de todos os donos que ele teve, e só os aluguéis', () => {
  const events = [
    paid('a', 100, 'urca'),
    paid('b', 300, 'urca'),
    paid('a', 150, 'saci'),
    paid('a', 100, 'saci'),
    paid('BANK', 9_000, 'saci', 'PURCHASE'),
    paid('a', 9_000, undefined, 'BONUS'),
    paid('b', 20, 'batel'),
  ];
  expect(topTitles(events, 2)).toEqual([
    { propertyId: 'urca', rent: 400, visits: 2, collectorId: 'b', changedHands: true },
    { propertyId: 'saci', rent: 250, visits: 2, collectorId: 'a', changedHands: false },
  ]);
  expect(topTitles([], 5)).toEqual([]);
});
