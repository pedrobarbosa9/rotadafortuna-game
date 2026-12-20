import { useEffect, useRef, type ReactNode, type TouchEvent } from 'react';
import { scrollBehavior } from '../../hooks/useMediaQuery';
import { useClient } from '../../services/store';
import { cellOf } from '../board/geometry';

/** Quanto os dedos precisam se afastar ou aproximar para valer como gesto. */
const PINCH_OUT = 1.2;
const PINCH_IN = 0.82;

interface BoardViewportProps {
  followId: string;
  zoomed: boolean;
  onZoom: (zoomed: boolean) => void;
  children: ReactNode;
}

const spread = ({ touches }: TouchEvent): number =>
  Math.hypot(touches[0]!.clientX - touches[1]!.clientX, touches[0]!.clientY - touches[1]!.clientY);

/**
 * Janela para o tabuleiro em telas pequenas. Por padrão ele aparece inteiro, o maior que couber.
 * Ampliado (botão ou pinça), todos os nomes ficam legíveis, ele rola com o dedo em qualquer
 * direção e acompanha o peão de quem joga.
 */
export function BoardViewport({ followId, zoomed, onZoom, children }: BoardViewportProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const pinchStart = useRef<number | null>(null);
  /** Ponto do tabuleiro (0 a 1) sob os dedos, para a pinça ampliar ali e não no peão. */
  const pinchPoint = useRef<{ x: number; y: number } | null>(null);
  const position = useClient((state) => state.scene.positions[followId] ?? 0);

  useEffect(() => {
    const element = viewport.current;
    if (!element || !zoomed) return;
    const { row, column } = cellOf(position);
    const target = pinchPoint.current ?? { x: (column - 0.5) / 11, y: (row - 0.5) / 11 };
    const wasPinched = pinchPoint.current !== null;
    pinchPoint.current = null;
    element.scrollTo({
      left: target.x * element.scrollWidth - element.clientWidth / 2,
      top: target.y * element.scrollHeight - element.clientHeight / 2,
      behavior: wasPinched ? 'instant' : scrollBehavior(),
    });
  }, [position, zoomed]);

  const move = (event: TouchEvent): void => {
    if (pinchStart.current === null || event.touches.length !== 2) return;
    const ratio = spread(event) / pinchStart.current;
    if (!zoomed && ratio > PINCH_OUT) {
      const box = viewport.current!.firstElementChild!.getBoundingClientRect();
      const [a, b] = [event.touches[0]!, event.touches[1]!];
      pinchPoint.current = {
        x: ((a.clientX + b.clientX) / 2 - box.left) / box.width,
        y: ((a.clientY + b.clientY) / 2 - box.top) / box.height,
      };
      onZoom(true);
    } else if (zoomed && ratio < PINCH_IN) onZoom(false);
    else return;
    pinchStart.current = null;
  };

  return (
    <div className="relative size-full [container-type:size]">
      <div
        ref={viewport}
        // A pinça é nossa; o navegador continua cuidando de arrastar.
        className={`size-full touch-pan-x touch-pan-y ${
          zoomed ? 'rolagem overflow-auto overscroll-contain' : 'grid place-items-center overflow-hidden'
        }`}
        onTouchStart={(event) => {
          pinchStart.current = event.touches.length === 2 ? spread(event) : null;
        }}
        onTouchMove={move}
        onTouchEnd={() => {
          pinchStart.current = null;
        }}
      >
        <div style={{ width: zoomed ? 'max(56rem, 160cqi)' : 'min(100cqi, 100cqb)' }}>{children}</div>
      </div>
    </div>
  );
}
