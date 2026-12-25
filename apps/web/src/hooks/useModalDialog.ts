import { useLayoutEffect, type RefObject } from 'react';

/** Último controle acionado. O Safari não dá foco a um botão clicado, então o foco sozinho não diz quem abriu a janela. */
let lastPressed: HTMLElement | null = null;
document.addEventListener(
  'click',
  ({ target }) => {
    if (target instanceof Element) lastPressed = target.closest<HTMLElement>('button, a[href], [tabindex]');
  },
  true,
);

const focused = (): HTMLElement | null =>
  document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;

const canFocus = (element: HTMLElement): boolean => element.isConnected && !element.matches(':disabled');

/** Onde continuar quando quem abriu a janela não existe mais: a decisão mudou enquanto ela estava aberta. */
const FALLBACK = '[data-decisao]';

/**
 * Abre a janela, com o foco em `data-foco-inicial`, se houver, e, ao fechar, devolve o foco a quem a abriu. Sem isso, quem usa teclado ou leitor de
 * tela recomeçaria do topo da página a cada consulta. O `close()` precisa rodar antes de o elemento
 * sair da página.
 */
export function useModalDialog(ref: RefObject<HTMLDialogElement | null>): void {
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = focused() ?? lastPressed;
    if (!dialog.open) dialog.showModal();
    // O navegador foca o primeiro botão e rola até ele. Se ele fica no fim, a janela abriria já no fim.
    const start = dialog.querySelector<HTMLElement>('[data-foco-inicial]');
    if (start) {
      start.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
    return () => {
      dialog.close();
      // Havendo outra janela aberta, o foco é dela.
      if (!focused()?.closest('dialog[open]') && opener && canFocus(opener)) opener.focus({ preventScroll: true });
      // Quem abriu pode estar saindo da página nesta mesma atualização, e levaria o foco junto.
      setTimeout(() => {
        if (!focused()) document.querySelector<HTMLElement>(FALLBACK)?.focus({ preventScroll: true });
      });
    };
  }, [ref]);
}
