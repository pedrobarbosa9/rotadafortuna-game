import { REACTIONS, REACTION_IDS, REACTION_NAMES } from '@rota/shared';
import { Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { react } from '../../services/client';

/** Uma palavra para a mesa toda, de uma lista fechada. Fecha ao escolher: a resposta aparece na lista de jogadores. */
export function ReactionPicker({ onClose }: { onClose: () => void }) {
  const { pending, run } = useAsync();
  return (
    <Modal title="Reagir" onClose={onClose} width="24rem">
      <ul className="grid grid-cols-6 gap-2 px-5 pt-3 pb-5">
        {REACTION_IDS.map((id) => {
          const name = REACTION_NAMES[id];
          return (
            <li key={id} className={name ? '' : 'col-span-3'}>
              <button
                type="button"
                className={`botao botao-papel h-full w-full px-1 ${name ? 'min-h-12 text-2xl' : 'text-sm'}`}
                aria-label={name}
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    await react(id);
                    onClose();
                  })
                }
              >
                {REACTIONS[id]}
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
