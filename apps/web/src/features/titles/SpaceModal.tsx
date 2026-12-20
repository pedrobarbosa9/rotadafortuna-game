import { getTitle } from '@rota/game-engine';
import type { BoardSpace } from '@rota/shared';
import { Modal } from '../../components/Modal';
import { useGame, useMyId } from '../../hooks/useGame';
import { TitleActions } from './TitleActions';
import { TitleDeed } from './TitleDeed';
import { spaceText } from './spaceTexts';

interface SpaceModalProps {
  space: BoardSpace;
  onClose: () => void;
  onTrade: (playerId: string, propertyId: string) => void;
}

/** Detalhe de qualquer casa tocada no tabuleiro. */
export function SpaceModal({ space, onClose, onTrade }: SpaceModalProps) {
  const game = useGame();
  const myId = useMyId();

  if (!('propertyId' in space)) {
    return (
      <Modal title={space.name} onClose={onClose} width="26rem">
        <p className="px-5 pt-2 pb-6 leading-relaxed">{spaceText(space, game.ruleset.economy)}</p>
      </Modal>
    );
  }

  const { propertyId } = space;
  const { ownerId } = game.properties[propertyId]!;
  const canOffer = ownerId !== null && ownerId !== myId && game.players[myId]?.status === 'ACTIVE';
  return (
    <Modal
      title={getTitle(propertyId).name}
      onClose={onClose}
      width="25rem"
      header={<TitleDeed state={game} propertyId={propertyId} />}
    >
      {ownerId === myId && <TitleActions propertyId={propertyId} />}
      {canOffer && (
        <div className="sticky bottom-0 border-t-2 border-papel-sombra bg-papel px-5 py-3 mesa:py-4">
          <button type="button" className="botao botao-ouro w-full" onClick={() => onTrade(ownerId, propertyId)}>
            Negociar com {game.players[ownerId]!.name}
          </button>
        </div>
      )}
    </Modal>
  );
}
