import { getTitle } from '@rota/game-engine';
import type { PropertyId } from '@rota/shared';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '../../components/Modal';
import { useGame } from '../../hooks/useGame';
import { TitleDeed } from './TitleDeed';

/**
 * O nome de um título, que abre a escritura por cima de onde se está. Só para consultar: quem decide uma compra, um lance
 * ou uma troca no celular não precisa sair do painel e achar a casa no tabuleiro para saber quanto ela cobra.
 */
export function DeedLink({ propertyId }: { propertyId: PropertyId }) {
  const game = useGame();
  const [isOpen, setIsOpen] = useState(false);
  const { name } = getTitle(propertyId);
  return (
    <>
      <button
        type="button"
        className="rounded-sm text-left underline decoration-dotted decoration-2 underline-offset-3 hover:decoration-solid toque:-my-3.5 toque:min-w-10 toque:py-3.5"
        title="Ver a escritura"
        data-escritura={propertyId}
        onClick={() => setIsOpen(true)}
      >
        {name}
      </button>
      {/* Fora do painel: dentro de um título, a escritura herdaria o negrito e o alinhamento dele. */}
      {isOpen &&
        createPortal(
          <Modal title={name} onClose={() => setIsOpen(false)} width="25rem" header={<TitleDeed state={game} propertyId={propertyId} />}>
            {null}
          </Modal>,
          document.body,
        )}
    </>
  );
}
