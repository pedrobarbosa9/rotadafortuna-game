/** Menos que isto é barra do navegador ou de um teclado físico, não o teclado na tela. */
const MIN_KEYBOARD_PX = 150;

const isTyping = (): boolean =>
  document.activeElement?.matches('input:not([type="checkbox"]), textarea') ?? false;

/**
 * No Android o teclado encolhe a página (`interactive-widget` no index.html), e o CSS se ajusta
 * sozinho. O Safari do iPhone ignora esse pedido: o teclado cobre a página, que continua com a mesma
 * altura, e o botão do lance ficaria atrás dele. Aqui medimos a parte que sobrou à vista e a
 * entregamos ao CSS. Onde a página já encolheu, a diferença é zero e nada acontece.
 */
export function watchKeyboard(): void {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;

  const update = (): void => {
    // Com a página ampliada pela pessoa, a parte à vista é menor por outro motivo.
    const isZoomed = viewport.scale > 1.05;
    const wasCovered = root.classList.contains('teclado-por-cima');
    // Tocar em "Dar lance" tira o foco do campo antes do clique. Se a mesa voltasse ao tamanho normal
    // nesse instante, o botão sairia de baixo do dedo: ela espera o teclado ir embora de fato.
    const isKeyboard = wasCovered || isTyping();
    const isCovered = !isZoomed && isKeyboard && root.clientHeight - viewport.height > MIN_KEYBOARD_PX;
    root.classList.toggle('teclado-por-cima', isCovered);
    if (!isCovered) {
      root.style.removeProperty('--altura-visivel');
      root.style.removeProperty('--topo-visivel');
      return;
    }
    root.style.setProperty('--altura-visivel', `${viewport.height}px`);
    // O Safari também desliza a página para mostrar o campo.
    root.style.setProperty('--topo-visivel', `${viewport.offsetTop}px`);
    if (!wasCovered) requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: 'nearest' }));
  };

  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  document.addEventListener('focusin', update);
}
