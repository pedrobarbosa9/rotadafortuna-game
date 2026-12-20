import { useClient } from '../services/store';

/**
 * Fala os acontecimentos principais a quem usa leitor de tela. Cada janela tem a sua, além da página:
 * com uma janela aberta, o navegador silencia tudo o que está fora dela. Pelo mesmo motivo, a da
 * janela repete também os avisos na tela.
 */
export function LiveRegion({ withToasts = false }: { withToasts?: boolean }) {
  const announcements = useClient((state) => state.announcements);
  const toasts = useClient((state) => state.toasts);
  return (
    <div className="sr-only" aria-live="polite" data-anuncios>
      {announcements.map(({ id, text }) => (
        <p key={id}>{text}</p>
      ))}
      {withToasts && toasts.map(({ id, text }) => <p key={`aviso-${id}`}>{text}</p>)}
    </div>
  );
}
