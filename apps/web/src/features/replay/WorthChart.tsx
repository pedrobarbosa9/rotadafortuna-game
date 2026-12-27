import { formatMoney, formatMoneyShort, type PlayerId } from '@rota/shared';
import { useMemo, useState, type PointerEvent } from 'react';
import { PLAYER_HEX } from '../../components/art/palette';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useGame } from '../../hooks/useGame';
import type { WorthLines } from '../../services/store';
import { exitOf, heightOf, spread, stagger, worthAt, worthPath, worthScale } from './worthPlot';

/** Coordenadas do desenho. Na tela ele estica até a largura que houver, e os traços não engrossam. */
const WIDTH = 1_000;
/** O tamanho do peão na ponta da linha. */
const MARK = 20;
/** Mais perto que isto, em parte da largura, dois peões que saíram ficariam um sobre o outro. */
const NEAR = 0.06;
/** Dois por fila, três ou quatro, conforme a mesa e a largura. */
const COLUMNS: Record<number, string> = { 2: 'grid-cols-2', 4: 'grid-cols-2 @md:grid-cols-4', 5: 'grid-cols-3 @md:grid-cols-5', 6: 'grid-cols-3 @md:grid-cols-6' };

/** Para o controle deslizante que anda pelas jogadas: a bolinha dele fica embaixo da linha do gráfico. */
export const SLIDER_WIDTH = 'w-[calc(100%-1.75rem)]';

interface WorthChartProps {
  worth: WorthLines;
  last: number;
  /** Posições em que cada turno começa. */
  turnStarts: readonly number[];
  position: number;
  onPick: (position: number) => void;
  height: number;
  /** Na repetição, o que ainda não passou fica apagado. */
  fadesFuture?: boolean;
}

/**
 * O patrimônio de cada pessoa ao longo da partida. A cor é a do peão, mas nunca sozinha: o próprio peão fecha cada linha,
 * e a lista embaixo diz o nome e o valor na jogada marcada. Tocar um nome destaca a linha dele. O teclado anda pelas
 * jogadas no controle deslizante de quem usa o gráfico.
 */
export function WorthChart({ worth, last, turnStarts, position, onPick, height, fadesFuture = false }: WorthChartProps) {
  const { order, players, worthGoal } = useGame();
  const [hovered, setHovered] = useState<number | null>(null);
  const [focusId, setFocusId] = useState<PlayerId | null>(null);
  const scale = useMemo(() => worthScale(worth), [worth]);
  const lines = useMemo(
    () => order.map((id) => ({ id, path: worthPath(worth[id] ?? [], last, scale, WIDTH, height) })),
    [order, worth, last, scale, height],
  );
  const shown = hovered ?? position;
  const y = (value: number): number => heightOf(value, scale, height);

  const x = (at: number): string => `${(at / Math.max(last, 1)) * 100}%`;

  const exits = order.flatMap((id) => ({ id, at: exitOf(worth[id]!) })).filter((exit): exit is { id: PlayerId; at: number } => exit.at !== null);
  exits.sort((a, b) => a.at - b.at);
  const floors = stagger(
    exits.map(({ at }) => at / Math.max(last, 1)),
    NEAR,
  );
  const finalists = order.filter((id) => exitOf(worth[id]!) === null);
  const ends = finalists.map((id) => y(worth[id]!.at(-1)!));
  // Com seis na mesa e pouca altura, eles se encostam, mas nenhum some.
  const gap = Math.min(MARK, height / finalists.length);
  const marks = spread(
    ends.map((end) => end - gap / 2),
    gap,
    height,
  );

  const positionAt = (event: PointerEvent<HTMLElement>): number => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.round(Math.min(Math.max((event.clientX - left) / width, 0), 1) * last);
  };

  return (
    <div className="@container">
      <div className="flex rounded-md bg-mesa py-2 pl-2 text-papel" role="img" aria-label="Patrimônio de cada pessoa ao longo da partida">
        <div
          className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y"
          style={{ height }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            onPick(positionAt(event));
          }}
          onPointerMove={(event) => {
            const at = positionAt(event);
            if (event.buttons > 0) onPick(at);
            else if (event.pointerType === 'mouse') setHovered(at);
          }}
          onPointerLeave={() => setHovered(null)}
        >
          {[scale.base, ...scale.ticks].map((tick, i) => (
            <div key={tick} className="absolute inset-x-0 border-t border-mesa-linha" style={{ top: y(tick) }}>
              {tick > 0 && (
                <span className={`absolute left-2 text-[0.65rem] leading-tight text-nevoa ${i === 0 ? 'bottom-0' : 'top-0'}`}>{formatMoneyShort(tick)}</span>
              )}
            </div>
          ))}
          {/* Enquanto ninguém chega perto, a meta fica acima do desenho, e não o achata. */}
          {worthGoal !== null && worthGoal < scale.top && (
            <div className="absolute inset-x-0 border-t border-dashed border-ouro" style={{ top: y(worthGoal) }}>
              <span className="absolute top-0 left-12 text-[0.65rem] leading-tight font-bold text-ouro">meta</span>
            </div>
          )}
          <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${WIDTH} ${height}`} preserveAspectRatio="none" aria-hidden="true">
            {lines.map(({ id, path }) => (
              <path
                key={id}
                d={path}
                fill="none"
                stroke={PLAYER_HEX[players[id]!.color]}
                strokeWidth={focusId === id ? 3.5 : 2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                opacity={focusId && focusId !== id ? 0.2 : 1}
              />
            ))}
          </svg>
          {fadesFuture && (
            <div className="absolute -inset-y-1 right-0 bg-mesa/65" style={{ left: x(position) }} />
          )}
          <div className="absolute inset-y-0 w-px bg-papel" style={{ left: x(shown) }}>
            {hovered !== null && (
              <span
                className={`absolute -top-1 bg-mesa px-1 text-[0.7rem] leading-tight font-bold whitespace-nowrap ${hovered > last / 2 ? 'right-1' : 'left-1'}`}
              >
                turno {turnStarts.findLastIndex((start) => start <= hovered) + 1}
              </span>
            )}
          </div>
          {order.map((id) => {
            const value = worthAt(worth, id, shown);
            return (
              value !== null && (
                <span
                  key={id}
                  className="absolute size-2 -translate-1/2 rounded-full ring-2 ring-mesa"
                  style={{ left: x(shown), top: y(value), background: PLAYER_HEX[players[id]!.color] }}
                />
              )
            );
          })}
          {/* Quem saiu antes do fim fica marcado onde saiu. */}
          {exits.map(({ id, at }, i) => (
            <span key={id} className="absolute -translate-x-1/2" style={{ left: x(at), bottom: floors[i]! * MARK * 0.8 }}>
              <PawnIcon pawn={players[id]!.pawn} color={players[id]!.color} className="size-5" />
            </span>
          ))}
        </div>
        <div className="relative w-9 shrink-0" style={{ height }}>
          <svg className="absolute inset-y-0 left-0 w-3 overflow-visible" height={height} aria-hidden="true">
            {finalists.map((id, i) => (
              <path key={id} d={`M0 ${ends[i]}L10 ${marks[i]! + gap / 2}`} stroke={PLAYER_HEX[players[id]!.color]} strokeWidth="1" />
            ))}
          </svg>
          {finalists.map((id, i) => (
            <span key={id} className="absolute left-3" style={{ top: marks[i]! + (gap - MARK) / 2 }}>
              <PawnIcon pawn={players[id]!.pawn} color={players[id]!.color} className="size-5" />
            </span>
          ))}
        </div>
      </div>
      <ul className={`mt-1.5 grid gap-x-1 ${COLUMNS[order.length] ?? 'grid-cols-3'}`} aria-label="Patrimônio nesta jogada">
        {order.map((id) => {
          const player = players[id]!;
          const value = worthAt(worth, id, shown);
          return (
            <li key={id} className="min-w-0">
              <button
                type="button"
                aria-pressed={focusId === id}
                title={`Destacar a linha de ${player.name}`}
                className={`flex w-full items-center gap-1 rounded-sm px-1 py-0.5 text-left leading-tight toque:min-h-11 ${focusId === id ? 'bg-papel-sombra' : ''}`}
                onClick={() => setFocusId(focusId === id ? null : id)}
              >
                <PawnIcon pawn={player.pawn} color={player.color} className="size-5 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate text-xs text-tinta-media">{player.name}</span>
                  <span className="dinheiro block text-sm" aria-label={value === null ? undefined : formatMoney(value)}>
                    {value === null ? 'Fora' : formatMoneyShort(value)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
