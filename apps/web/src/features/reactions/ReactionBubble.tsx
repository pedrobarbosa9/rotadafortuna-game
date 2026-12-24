import { REACTIONS, REACTION_NAMES, type PlayerId } from '@rota/shared';
import { useClient } from '../../services/store';

/** O que a pessoa acabou de dizer, por cima do cartão dela. O leitor de tela já ouviu pelo anúncio. */
export function ReactionBubble({ playerId, compact }: { playerId: PlayerId; compact: boolean }) {
  const current = useClient((state) => state.reactions[playerId]);
  if (!current) return null;
  const isFigure = REACTION_NAMES[current.reaction] !== undefined;
  return (
    <span
      key={current.id}
      data-reacao={current.reaction}
      aria-hidden="true"
      className={`aparecer pointer-events-none absolute z-30 rounded-lg border-2 border-tinta bg-ouro px-2 py-0.5 leading-tight font-extrabold text-tinta ${
        compact ? 'top-1/2 left-2' : 'right-2 bottom-1'
      } ${isFigure ? 'text-2xl' : 'text-sm'}`}
    >
      {REACTIONS[current.reaction]}
    </span>
  );
}
