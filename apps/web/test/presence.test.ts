import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SHORT_ABSENCE_MS, createPresenceNews } from '../src/services/presence';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function listen() {
  const heard: string[] = [];
  return { heard, news: createPresenceNews((id, what) => heard.push(`${id} ${what}`)) };
}

it('uma queda curta não vira aviso, nem na saída nem na volta', () => {
  const { heard, news } = listen();
  for (let i = 0; i < 5; i++) {
    news.dropped('a');
    vi.advanceTimersByTime(SHORT_ABSENCE_MS - 1);
    news.returned('a');
  }
  vi.advanceTimersByTime(SHORT_ABSENCE_MS * 2);
  expect(heard).toEqual([]);
});

it('a ausência que dura é contada uma vez, e a volta também', () => {
  const { heard, news } = listen();
  news.dropped('a');
  news.dropped('b');
  vi.advanceTimersByTime(SHORT_ABSENCE_MS);
  news.returned('b');
  news.returned('b');
  expect(heard).toEqual(['a AWAY', 'b AWAY', 'b BACK']);
});

it('quem saiu da sala não rende mais nada', () => {
  const { heard, news } = listen();
  news.dropped('a');
  news.left('a');
  vi.advanceTimersByTime(SHORT_ABSENCE_MS);
  news.returned('a');
  expect(heard).toEqual([]);
});
