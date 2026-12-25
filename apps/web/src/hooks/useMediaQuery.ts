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

/**
 * Largura suficiente para tabuleiro e painéis lado a lado: 1100 px. Em `rem`, quem usa letra grande no navegador recebe a
 * mesa de toque antes, porque as colunas de texto já não caberiam. É o `mesa` de styles/index.css.
 */
export const useIsDesk = (): boolean => useMediaQuery('(min-width: 68.75rem)');

/** O apontador principal é o dedo: erra mais e não tem como "passar por cima" antes. */
export const useIsTouch = (): boolean => useMediaQuery('(pointer: coarse)');

/** Rolagem animada, a menos que a pessoa tenha pedido menos movimento. */
export const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
