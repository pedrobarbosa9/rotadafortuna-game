import { getTurnActions } from '@rota/game-engine';
import { Flag } from 'lucide-react';
import { useState } from 'react';
import { ConfirmModal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { useClient } from '../../services/store';
import { standingText } from './ending';

/** Parar e contar a fortuna, se a mesa quiser. Sem isto, a partida sem relógio só acabaria com todos falindo ou saindo. */
export function ProposeEndButton() {
  const game = useGame();
  const myId = useMyId();
  const isLocal = useClient((state) => state.local !== null);
  const [isAsking, setIsAsking] = useState(false);
  const { pending, run } = useAsync();
  // Outra pessoa propôs antes: a pergunta some, e não pode voltar sozinha quando a mesa responder.
  if (isAsking && game.ending) setIsAsking(false);
  if (isLocal || game.players[myId]?.status !== 'ACTIVE' || game.phase === 'GAME_OVER' || game.ending) return null;
  const { allowed, reason } = getTurnActions(game, myId).proposeEnd;
  return (
    <>
      <button
        type="button"
        className="flex items-center gap-1.5 rounded text-left whitespace-nowrap toque:min-h-11 hover:text-ouro disabled:whitespace-normal disabled:hover:text-inherit"
        disabled={!allowed || pending}
        onClick={() => setIsAsking(true)}
      >
        <Flag className="size-4 shrink-0" aria-hidden="true" />
        {reason ?? 'Encerrar por acordo'}
      </button>
      {isAsking && (
        <ConfirmModal
          title="Propor o fim da partida?"
          text={`Se a mesa inteira concordar, a partida acaba na hora e vence quem tem o maior patrimônio. ${standingText(game, myId)}`}
          confirmLabel="Propor à mesa"
          cancelLabel="Continuar jogando"
          isHarmless
          onClose={() => setIsAsking(false)}
          onConfirm={() => {
            setIsAsking(false);
            run(() => act({ type: 'PROPOSE_END' }));
          }}
        />
      )}
    </>
  );
}
