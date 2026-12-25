import type { PropertyId } from '@rota/shared';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS } from '../../components/art/palette';
import { useGame, useMyId } from '../../hooks/useGame';
import { groupOutlook } from './groupOutlook';

/** De quem são os outros terrenos da cor: é o que faz um título valer mais, ou menos, do que o preço. */
export function GroupStatus({ propertyId }: { propertyId: PropertyId }) {
  const game = useGame();
  const myId = useMyId();
  const outlook = groupOutlook(game, propertyId);
  if (!outlook) return null;
  const { name, others, closesFor } = outlook;
  return (
    <div className="text-left text-sm leading-snug" data-grupo>
      {closesFor && (
        <p className={`font-bold ${closesFor === myId ? 'text-esmeralda' : 'text-coral'}`}>
          {closesFor === myId ? `Com ele, você completa ${name}.` : `${game.players[closesFor]!.name} só precisa dele para completar ${name}.`}
        </p>
      )}
      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1" aria-label={`Outros terrenos de ${name}`}>
        {others.map(({ land, ownerId }) => {
          const owner = ownerId ? game.players[ownerId] : null;
          return (
            <li key={land.id} className="flex items-center gap-1.5 text-tinta-media">
              <span className="relative h-4 w-2.5 shrink-0 overflow-hidden rounded-xs" style={{ background: GROUP_COLORS[land.groupId] }}>
                <MotifFill groupId={land.groupId} />
              </span>
              <span>
                {land.name}
                <span className="sr-only">:</span>{' '}
                <span className="font-semibold text-tinta">{owner ? (ownerId === myId ? 'seu' : owner.name) : 'livre'}</span>
              </span>
              {owner && <PawnIcon pawn={owner.pawn} color={owner.color} className="size-4.5" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
