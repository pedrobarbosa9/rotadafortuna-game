import { ROOM_RETENTION_DAYS } from '@rota/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession, lastName, saveSession, savedSession, savedSessions, tabSession } from '../src/services/sessionStorage';
import { browserStore, tabStore } from '../src/services/storage';

const DAY_MS = 86_400_000;
const TODAY = Date.UTC(2026, 11, 24);
const seat = (code: string, token = `token-${code}`) => ({ code, playerId: `id-${code}`, name: 'Ana', token });
const codes = (now = Date.now()): string[] => savedSessions(now).map(({ code }) => code);

// Aqui não há `window`: é o mesmo que um navegador que recusa o armazenamento, e tudo vale na memória.
beforeEach(() => {
  for (const store of [browserStore, tabStore]) for (const key of store.keys()) store.remove(key);
  vi.useFakeTimers({ now: TODAY });
  return () => vi.useRealTimers();
});

describe('lugares guardados neste navegador', () => {
  it('do mais recente ao mais antigo, com o último apelido usado', () => {
    for (const code of ['AAAAAA', 'BBBBBB', 'CCCCCC']) {
      saveSession(seat(code));
      vi.advanceTimersByTime(1_000);
    }
    saveSession({ ...seat('AAAAAA'), name: 'Aninha' });
    expect(codes()).toEqual(['AAAAAA', 'CCCCCC', 'BBBBBB']);
    expect(lastName()).toBe('Aninha');
  });

  it('o apelido e o token somem junto com a sala, no prazo que a página promete', () => {
    saveSession(seat('AAAAAA'));
    expect(codes(TODAY + ROOM_RETENTION_DAYS * DAY_MS)).toEqual(['AAAAAA']);
    expect(codes(TODAY + ROOM_RETENTION_DAYS * DAY_MS + 1)).toEqual([]);
    expect(savedSession('AAAAAA')).toBeNull();
  });

  it('os guardados por versões anteriores, sem hora, ganham o prazo inteiro a partir de agora', () => {
    browserStore.set('rota-da-fortuna:sala:AAAAAA', JSON.stringify(seat('AAAAAA')));
    expect(codes(TODAY)).toEqual(['AAAAAA']);
    expect(codes(TODAY + ROOM_RETENTION_DAYS * DAY_MS)).toEqual(['AAAAAA']);
    expect(codes(TODAY + ROOM_RETENTION_DAYS * DAY_MS + 1)).toEqual([]);
  });

  it('o que não dá para ler some, sem derrubar a lista nem tocar no que é de outro', () => {
    browserStore.set('rota-da-fortuna:sala:AAAAAA', '{"code":');
    browserStore.set('outro-site:sala:BBBBBB', 'dele');
    saveSession(seat('CCCCCC'));
    expect(codes()).toEqual(['CCCCCC']);
    expect(browserStore.get('rota-da-fortuna:sala:AAAAAA')).toBeNull();
    expect(browserStore.get('outro-site:sala:BBBBBB')).toBe('dele');
  });

  it('esquecer o lugar desta aba não apaga o de outra pessoa que usa o mesmo navegador', () => {
    saveSession(seat('AAAAAA', 'token-da-ana'));
    browserStore.set('rota-da-fortuna:sala:AAAAAA', JSON.stringify(seat('AAAAAA', 'token-da-bia')));
    forgetSession('AAAAAA');
    expect(tabSession('AAAAAA')).toBeNull();
    expect(savedSession('AAAAAA')?.token).toBe('token-da-bia');
  });
});
