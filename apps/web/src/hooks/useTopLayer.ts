import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Mantém um elemento acima de tudo, inclusive das janelas. Um <dialog> aberto cobre qualquer
 * z-index; só outro elemento da camada do topo fica à frente dele, e vale a ordem de chegada.
 * Por isso o elemento volta ao topo sempre que `content` muda. Usar com popover="manual".
 *
 * Navegadores sem popover (Safari anterior ao 17) mostram o elemento como um bloco fixo comum:
 * ele fica atrás das janelas, mas a página funciona. Por isso o z-index continua nas classes.
 */
export function useTopLayer<T extends HTMLElement>(content: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof element.showPopover !== 'function') return;
    if (element.matches(':popover-open')) element.hidePopover();
    element.showPopover();
  }, [content]);
  return ref;
}
