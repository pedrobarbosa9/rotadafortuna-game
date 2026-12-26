import { rankPlayers } from '@rota/game-engine';
import { formatMoney, type Money } from '@rota/shared';
import { Hotel, House } from 'lucide-react';
import { useGame, useMyId } from '../../hooks/useGame';
import { goalProgress } from '../goal/goal';
import { MatchClock } from './MatchClock';

/** `percent` é nulo para quem só assiste: a meta já está escrita ao lado. */
function goalText(percent: number | null, worthGoal: Money): string {
  if (percent === null) return 'Vence quem começar a própria vez com ela.';
  return percent === 100 ? 'Na meta: vença começando a próxima vez com ela.' : `${percent}% da meta de ${formatMoney(worthGoal)}.`;
}

/**
 * O tempo que resta e o que decide a partida pelo relógio ou pela meta, com a mesma conta que o servidor fará. Quem
 * assiste vê só o relógio e a meta. Na mesa sem nenhum dos dois, nada disto existe.
 */
export function Standing() {
  const game = useGame();
  const myId = useMyId();
  const { clock, ruleset } = game;
  const worthGoal = game.phase === 'GAME_OVER' ? null : game.worthGoal;
  if (!clock && worthGoal === null) return null;
  const isPlaying = game.players[myId]?.status === 'ACTIVE';
  const standings = rankPlayers(game);
  const mine = standings.find(({ playerId }) => playerId === myId);
  const hasWorth = isPlaying || worthGoal !== null;
  return (
    <div className="rounded-lg bg-mesa-alta px-3 py-2 text-sm font-semibold text-nevoa">
      {clock && <MatchClock timer={clock} />}
      {hasWorth && (
        <p className="flex items-center justify-between gap-3">
          <span>{isPlaying ? 'Seu patrimônio' : 'Meta de patrimônio'}</span>
          <span className="dinheiro text-base text-papel">{formatMoney(isPlaying ? mine!.netWorth : worthGoal!)}</span>
        </p>
      )}
      {/* Duas linhas: no notebook com seis na mesa, uma a mais tira um saldo da vista. O resto está na janela de cada pessoa. */}
      {hasWorth && (
        <p className="mt-0.5 text-xs leading-snug font-normal">
          {worthGoal !== null && `${goalText(goalProgress(game, myId), worthGoal)} `}
          {isPlaying && clock && `${mine!.place}º de ${standings.length} se o tempo acabasse agora. `}
          {(worthGoal === null || !clock) && `Construções contam por ${ruleset.economy.buildingSalePercent}% do que custaram.`}
        </p>
      )}
    </div>
  );
}

/** Peças que restam no banco. Sem elas, ninguém constrói. */
export function BankStock({ className }: { className: string }) {
  const { bank } = useGame();
  return (
    <div className={`flex items-center justify-between gap-3 text-sm font-semibold text-nevoa ${className}`}>
      <span>Estoque do banco</span>
      <span className="flex gap-4 text-papel">
        <span className="flex items-center gap-1.5">
          <House className="size-4" aria-hidden="true" />
          <span className="dinheiro text-base">{bank.houses}</span>
          <span className="sr-only">casas</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Hotel className="size-4" aria-hidden="true" />
          <span className="dinheiro text-base">{bank.hotels}</span>
          <span className="sr-only">hotéis</span>
        </span>
      </span>
    </div>
  );
}
