import { BRAND } from '@rota/shared';
import { useState } from 'react';
import { browserStore } from '../../services/storage';

const KEY = `${BRAND.storagePrefix}:aviso-cores`;

/**
 * O modo escuro do Samsung Internet repinta a página, ignora o pedido de não fazer isso e responde
 * que está no modo claro. Como não dá para saber se está ligado, o aviso aparece uma vez a todos que
 * usam esse navegador, no lobby: antes de a cor do bairro importar.
 */
export function ColorNotice() {
  const [isOpen, setIsOpen] = useState(() => /SamsungBrowser/.test(navigator.userAgent) && browserStore.get(KEY) === null);
  if (!isOpen) return null;
  return (
    <p className="sobre-papel mt-4 flex items-center gap-3 rounded-xl bg-papel py-2 pr-2 pl-4 text-sm leading-snug text-tinta">
      <span className="flex-1">
        Se as cores dos bairros parecerem trocadas, desligue o modo escuro do Samsung Internet ou abra o jogo no Chrome.
      </span>
      <button
        type="button"
        className="botao botao-papel botao-compacto shrink-0"
        onClick={() => {
          browserStore.set(KEY, 'visto');
          setIsOpen(false);
        }}
      >
        Entendi
      </button>
    </p>
  );
}
