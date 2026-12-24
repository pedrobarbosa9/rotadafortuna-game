import { actingPlayerId } from '@rota/game-engine';
import type { GameEvent } from '@rota/shared';
import { Gavel } from 'lucide-react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { Dice } from '../board/Dice';
import { describeEvent } from '../history/describeEvent';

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
  return (
    <div className="flex items-center gap-5">
      <Dice
        values={dice?.values ?? null}
        rolling={dice?.rolling ?? false}
        rollId={dice?.rollId ?? 0}
        size={size}
        faded={game.dice === null && !busy}
      />
      {dice && !dice.rolling && (game.dice !== null || busy) && (
        <p className="dinheiro text-3xl" aria-hidden="true">
          = {dice.values[0] + dice.values[1]}
        </p>
      )}
    </div>
  );
}

const IMPORTANT: ReadonlySet<GameEvent['type']> = new Set<GameEvent['type']>([
  'MONEY',
  'PROPERTY_BOUGHT',
  'PURCHASE_DECLINED',
  'RENT_SKIPPED',
  'CARD_DRAWN',
  'TURN_TIMED_OUT',
  'JAILED',
  'JAIL_ROLL_FAILED',
  'RELEASED',
  'AUCTION_WON',
  'AUCTION_UNSOLD',
  'TRADE_ACCEPTED',
  'PLAYER_ELIMINATED',
]);

/** Últimos acontecimentos relevantes, para quem desviou o olhar da mesa. */
export function RecentSummary({ count }: { count: number }) {
  const game = useGame();
  const history = useClient((state) => state.history);
  // Do fim para o começo: o histórico tem centenas de linhas, e a cada acontecimento só as últimas interessam.
  const lines: { seq: number; text: string }[] = [];
  for (let i = history.length - 1; i >= 0 && lines.length < count; i--) {
    const event = history[i]!;
    const line = IMPORTANT.has(event.type) ? describeEvent(event, game) : null;
    if (line) lines.unshift({ seq: event.seq, text: line.text });
  }
  return (
    <ul className="so-com-espaco space-y-0.5 px-2 text-center text-xs leading-snug text-white/90 sm:text-sm" aria-label="Resumo da rodada">
      {lines.map(({ seq, text }, index) => (
        <li key={seq} className={`line-clamp-2 mesa:line-clamp-none ${index === lines.length - 1 ? 'font-semibold text-white' : 'opacity-75'}`}>
          {text}
        </li>
      ))}
    </ul>
  );
}
