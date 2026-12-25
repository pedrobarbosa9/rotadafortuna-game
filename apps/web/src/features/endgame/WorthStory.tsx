import { ChartLine } from 'lucide-react';
import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { fetchReplay } from '../../services/client';
import { SLIDER_WIDTH, WorthChart } from '../replay/WorthChart';
import { Tape } from '../replay/tape';
import { TopTitles } from './TopTitles';

/**
 * O patrimônio de cada pessoa do começo ao fim, e de onde ele veio. Só a pedido: a partida inteira vem do servidor e é refeita no aparelho,
 * e quem quer só ver quem venceu não paga por isso.
 */
export function WorthStory() {
  const [tape, setTape] = useState<Tape | null>(null);
  const [position, setPosition] = useState(0);
  const { pending, run } = useAsync();
  if (!tape) {
    return (
      <button
        type="button"
        className="botao botao-papel botao-compacto"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const next = await Tape.record(await fetchReplay());
            setPosition(next.last);
            setTape(next);
          })
        }
      >
        <ChartLine className="size-4" aria-hidden="true" />
        {pending ? 'Preparando…' : 'Ver a fortuna turno a turno'}
      </button>
    );
  }
  const turn = `Turno ${tape.turnAt(position) + 1} de ${tape.turnStarts.length}`;
  return (
    <>
      <figure>
        <figcaption className="flex items-baseline justify-between gap-3 pb-1.5">
          <h2 className="font-extrabold">A fortuna turno a turno</h2>
          <span className="text-sm whitespace-nowrap text-tinta-media">{turn}</span>
        </figcaption>
        <WorthChart worth={tape.worthLines} last={tape.last} turnStarts={tape.turnStarts} position={position} onPick={setPosition} height={160} />
        <input
          type="range"
          className={`mt-1 block h-6 accent-cobalto toque:h-9 ${SLIDER_WIDTH}`}
          aria-label="Momento da partida"
          aria-valuetext={turn}
          min={0}
          max={tape.last}
          value={position}
          onChange={(event) => setPosition(Number(event.target.value))}
        />
      </figure>
      <TopTitles tape={tape} />
    </>
  );
}
