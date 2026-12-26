import { useSyncExternalStore } from 'react';

const NAVIGATION = 'rota:navegar';

export function watchRoute(notify: () => void): () => void {
  window.addEventListener('popstate', notify);
  window.addEventListener('hashchange', notify);
  window.addEventListener(NAVIGATION, notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener('hashchange', notify);
    window.removeEventListener(NAVIGATION, notify);
  };
}

export function navigate(path: string): void {
  const { pathname, hash } = window.location;
  if (path !== pathname + hash) {
    window.history.pushState(null, '', path);
    window.scrollTo(0, 0);
  }
  window.dispatchEvent(new Event(NAVIGATION));
}

/**
 * O código da sala é o convite. Depois do "#" ele não sai do navegador: não vai em pedido nenhum, e nenhum servidor,
 * proxy ou túnel no caminho consegue registrá-lo.
 */
export const roomPath = (code: string): string => `/#/sala/${code}`;

/** O convite para só assistir. */
export const watchPath = (code: string): string => `/#/assistir/${code}`;
export const REPLAY_PATH = '/#/replay';
export const LESSON_PATH = '/#/aprender';

const ROOM = /^\/sala\/([A-Za-z0-9]{4,12})\/?$/;
const WATCH = /^\/assistir\/([A-Za-z0-9]{4,12})\/?$/;

/** Os convites de antes traziam o código no caminho. Continuam abrindo, e o endereço é trocado antes de mostrar a página. */
export function adoptOldLink(): void {
  const old = ROOM.exec(window.location.pathname);
  if (old) window.history.replaceState(null, '', roomPath(old[1]!.toUpperCase()));
}

export type Route = { page: 'home' | 'replay' | 'lesson' } | { page: 'room' | 'watch'; code: string };

export function routeOf(path: string): Route {
  const room = ROOM.exec(path);
  if (room) return { page: 'room', code: room[1]!.toUpperCase() };
  const watch = WATCH.exec(path);
  if (watch) return { page: 'watch', code: watch[1]!.toUpperCase() };
  if (path === REPLAY_PATH.slice(2)) return { page: 'replay' };
  if (path === LESSON_PATH.slice(2)) return { page: 'lesson' };
  return { page: 'home' };
}

/** São poucas telas com endereço próprio; não justifica uma biblioteca de rotas. */
export function useRoute(): Route {
  return routeOf(useSyncExternalStore(watchRoute, () => window.location.hash.slice(1)));
}
