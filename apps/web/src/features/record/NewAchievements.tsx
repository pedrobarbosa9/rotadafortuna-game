import { Trophy } from 'lucide-react';
import { useState } from 'react';
import { useGame, useMyId } from '../../hooks/useGame';
import { noteMatch } from './record';

/** Anota a partida neste aparelho e mostra o que ela trouxe. Nada aparece para quem não ganhou uma conquista nova. */
export function NewAchievements() {
  const game = useGame();
  const myId = useMyId();
  const [gained] = useState(() => noteMatch(game, myId));
  if (gained.length === 0) return null;
  return (
    <div className="border-t-2 border-tinta bg-ouro/35 p-5" data-conquistas-novas>
      <h2 id="conquistas-novas" className="font-extrabold">
        {gained.length === 1 ? 'Conquista nova' : 'Conquistas novas'}
      </h2>
      <ul aria-labelledby="conquistas-novas" className="mt-1.5 space-y-1 text-sm leading-snug">
        {gained.map(({ id, name, how }) => (
          <li key={id} className="flex items-start gap-2">
            <Trophy className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-bold">{name}.</span> {how}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
