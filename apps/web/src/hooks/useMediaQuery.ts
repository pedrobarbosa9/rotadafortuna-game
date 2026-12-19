import { useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Tela em que os nomes das casas ficariam ilegíveis com o tabuleiro inteiro. */
export const useIsPhone = (): boolean => useMediaQuery('(max-width: 639px)');

/** Largura suficiente para tabuleiro e painéis lado a lado. */
export const useIsDesk = (): boolean => useMediaQuery('(min-width: 1100px)');
