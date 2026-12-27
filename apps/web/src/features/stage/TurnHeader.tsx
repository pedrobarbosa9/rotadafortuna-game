import { actingPlayerId } from '@rota/game-engine';
import { Gavel } from 'lucide-react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { Dice } from '../board/Dice';

/** Placa de rua com o nome de quem joga agora. */
export function TurnPlate() {
  const game = useGame();
  const myId = useMyId();
  const playerId = actingPlayerId(game) ?? game.currentPlayerId;
  const player = game.players[playerId]!;
  const text = playerId === myId ? 'Sua vez' : `Vez de ${player.name}`;
  return (
    <div className="placa flex max-w-[92%] items-center gap-2 py-1 pr-4 pl-2.5 text-[clamp(1rem,5cqw,1.25rem)] font-extrabold mesa:py-1.5 mesa:pr-5 mesa:pl-3">
      {game.phase === 'AUCTION' ? (
        <Gavel className="size-7" aria-hidden="true" />
      ) : (
        <PawnIcon pawn={player.pawn} color={player.color} className="size-7 mesa:size-9" />
      )}
      <span className="truncate">{game.phase === 'AUCTION' ? 'Leilão' : text}</span>
    </div>
  );
}

export function TableDice({ size }: { size: string }) {
  const game = useGame();
  const dice = useClient((state) => state.scene.dice);
  const busy = useClient((state) => state.scene.busy);
  // Os dados que levaram ao leilão não ajudam ninguém a decidir um lance.
  if (game.phase === 'AUCTION') return null;
  return (
    <div className="flex items-center gap-5">
      <Dice
        values={dice?.values ?? null}
        rolling={dice?.rolling ?? false}
        rollId={dice?.rollId ?? 0}
        size={size}
        faded={game.dice === null && !busy}
        color={game.players[game.currentPlayerId]?.color}
      />
      {dice && !dice.rolling && (game.dice !== null || busy) && (
        <p className="dinheiro text-3xl" aria-hidden="true">
          = {dice.values[0] + dice.values[1]}
        </p>
      )}
    </div>
  );
}
