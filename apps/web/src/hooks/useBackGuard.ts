import { useEffect } from 'react';

/**
 * Segura o "voltar" do celular. Arrastar o tabuleiro a partir da borda da tela aciona esse gesto,
 * e sem isto a pessoa sairia da partida sem querer. Enquanto `active`, há um passo a mais no
 * histórico do navegador: voltar consome esse passo e chama `onBack`, que decide o que fazer.
 *
 * O passo só é criado depois do primeiro toque, porque os navegadores ignoram os que uma página
 * cria sozinha.
 */
export function useBackGuard(active: boolean, onBack: () => void): void {
  useEffect(() => {
    if (!active) return;
    const isGuarded = (): boolean => (window.history.state as { mesa?: boolean } | null)?.mesa === true;
    const raise = (): void => {
      if (!isGuarded()) window.history.pushState({ mesa: true }, '');
    };
    const handle = (): void => {
      if (!isGuarded()) onBack();
    };
    window.addEventListener('pointerdown', raise);
    window.addEventListener('popstate', handle);
    return () => {
      window.removeEventListener('pointerdown', raise);
      window.removeEventListener('popstate', handle);
    };
  }, [active, onBack]);
}
