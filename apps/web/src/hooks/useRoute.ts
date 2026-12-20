import { useSyncExternalStore } from 'react';

const NAVIGATION = 'rota:navegar';

function subscribe(notify: () => void): () => void {
  window.addEventListener('popstate', notify);
  window.addEventListener(NAVIGATION, notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener(NAVIGATION, notify);
  };
}

export function navigate(path: string): void {
  if (path !== window.location.pathname) {
    window.history.pushState(null, '', path);
    window.scrollTo(0, 0);
  }
  window.dispatchEvent(new Event(NAVIGATION));
}

export const roomPath = (code: string): string => `/sala/${code}`;

/** São só duas telas com endereço próprio; não justifica uma biblioteca de rotas. */
export function useRoute(): { page: 'home' } | { page: 'room'; code: string } {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname);
  const match = /^\/sala\/([A-Za-z0-9]{4,12})\/?$/.exec(path);
  return match ? { page: 'room', code: match[1]!.toUpperCase() } : { page: 'home' };
}
