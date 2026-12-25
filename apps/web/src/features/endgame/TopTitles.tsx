import { getTitle } from '@rota/game-engine';
import { formatMoney } from '@rota/shared';
import { useMemo } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useGame } from '../../hooks/useGame';
import type { Tape } from '../replay/tape';
import { topTitles } from './titleIncome';

const SHOWN = 5;

/** Onde estava o dinheiro. Com quem perdeu, é a parte da partida que dá vontade de jogar a próxima de outro jeito. */
export function TopTitles({ tape }: { tape: Tape }) {
  const { players } = useGame();
  const titles = useMemo(() => topTitles(tape.historyUntil(tape.last, Infinity), SHOWN), [tape]);
  if (titles.length === 0) return null;
  const most = titles[0]!.rent;
  return (
    <section className="mt-5" aria-labelledby="titulos-que-renderam">
      <h2 id="titulos-que-renderam" className="font-extrabold">
        Os títulos que mais renderam
      </h2>
      <ol className="mt-1.5 space-y-1.5">
        {titles.map(({ propertyId, rent, visits, collectorId, changedHands }) => {
          const owner = players[collectorId]!;
          return (
            <li key={propertyId} className="flex items-center gap-2">
              <PawnIcon pawn={owner.pawn} color={owner.color} className="size-7 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 leading-tight">
                  <span className="font-bold">{getTitle(propertyId).name}</span>
                  <span className="dinheiro whitespace-nowrap">{formatMoney(rent)}</span>
                </p>
                <span className="my-0.5 block h-1.5 rounded-r-sm bg-cobalto" style={{ width: `${(rent / most) * 100}%` }} aria-hidden="true" />
                <p className="text-xs leading-tight text-tinta-media">
                  {visits === 1 ? '1 aluguel' : `${visits} aluguéis`}
                  {changedHands ? ', a maior parte' : ''} para {owner.name}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
