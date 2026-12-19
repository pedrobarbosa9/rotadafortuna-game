import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useIsPhone } from '../../hooks/useMediaQuery';
import { useClient } from '../../services/store';
import { cellOf } from '../board/geometry';

const ZOOM = 2.3;

/**
 * No celular o tabuleiro inteiro cabe na largura, com ícones e siglas no lugar dos nomes.
 * Ampliado, fica legível e rolável, acompanhando o peão de quem está jogando.
 */
export function ZoomableBoard({ followId, children }: { followId: string; children: ReactNode }) {
  const isPhone = useIsPhone();
  const [zoomed, setZoomed] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const position = useClient((state) => state.scene.positions[followId] ?? 0);

  useEffect(() => {
    const element = viewport.current;
    if (!element || !zoomed) return;
    const { row, column } = cellOf(position);
    const size = element.scrollWidth;
    const center = (track: number): number => ((track - 0.5) / 11) * size;
    element.scrollTo({
      left: center(column) - element.clientWidth / 2,
      top: center(row) - element.clientHeight / 2,
      behavior: 'smooth',
    });
  }, [position, zoomed]);

  return (
    <div className="relative">
      <div
        ref={viewport}
        className={`aspect-square w-full ${zoomed ? 'rolagem overflow-auto overscroll-contain' : 'overflow-hidden'}`}
      >
        <div className={isPhone && !zoomed ? 'tabuleiro-mini' : ''} style={{ width: zoomed ? `${ZOOM * 100}%` : '100%' }}>
          {children}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setZoomed((value) => !value)}
        className={`botao botao-papel absolute size-11 p-0 ${zoomed ? 'right-2 bottom-2' : 'right-[15%] bottom-[15%]'}`}
        aria-label={zoomed ? 'Ver o tabuleiro inteiro' : 'Ampliar o tabuleiro'}
      >
        {zoomed ? <Minimize2 className="size-5" aria-hidden="true" /> : <Maximize2 className="size-5" aria-hidden="true" />}
      </button>
    </div>
  );
}
