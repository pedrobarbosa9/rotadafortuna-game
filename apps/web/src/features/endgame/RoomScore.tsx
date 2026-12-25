import { PawnIcon } from '../../components/art/PawnIcon';
import { useClient } from '../../services/store';
import { scoreOf, winsText } from './score';

/** O placar da noite: quantas partidas cada pessoa venceu nesta sala, contando esta. */
export function RoomScore() {
  const players = useClient((state) => state.room?.players);
  const score = players && scoreOf(players);
  if (!score) return null;
  return (
    <div className="border-t-2 border-tinta p-5">
      <h2 id="placar" className="font-extrabold">
        Placar da sala
      </h2>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm" aria-labelledby="placar">
        {score.map(({ id, name, pawn, color, wins }) => (
          <li key={id} className="flex items-center gap-1.5">
            <PawnIcon pawn={pawn} color={color} className="size-7" />
            <span>
              <span className="font-bold">{name}</span>, {wins === 0 ? 'nenhuma ainda' : winsText(wins)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
