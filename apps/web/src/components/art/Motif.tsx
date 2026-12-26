import type { ReactNode } from 'react';
import { usePreferences } from '../../services/preferences';
import { FloorPattern } from './floors';
import { GROUP_COLORS } from './palette';

/** Desenho de cada motivo em um ladrilho de 12 x 12, em branco sobre a cor do grupo. */
const MOTIFS: Record<string, ReactNode> = {
  belem: <path d="M0 11h9V3H3v5h3" fill="none" stroke="#fff" strokeWidth="1.5" />,
  salvador: <path d="M1 0h2v12H1zM5 0h1v12H5zM8 0h2.500v12H8z" fill="#fff" />,
  'recife-olinda': <path d="M6 6L0 0h6zM6 6l6-6v6zM6 6l6 6H6zM6 6L0 12V6z" fill="#fff" />,
  'fortaleza-natal': (
    <path d="M0 12a6 6 0 0 1 12 0M3 12a3 3 0 0 1 6 0M-6 6a6 6 0 0 1 12 0M6 6a6 6 0 0 1 12 0" fill="none" stroke="#fff" strokeWidth="1.2" />
  ),
  'belo-horizonte': (
    <path d="M0 12V9a3 3 0 0 1 6 0v3zM6 12V5.500a3 3 0 0 1 6 0V12z" fill="#fff" />
  ),
  sul: <path d="M6 1c2.800 3 2.800 7 0 10-2.800-3-2.800-7 0-10zM0-5c2.800 3 2.800 7 0 10M12-5c-2.800 3-2.800 7 0 10M0 7c2.800 3 2.800 7 0 10M12 7c-2.800 3-2.800 7 0 10" fill="#fff" />,
  'rio-sp': (
    <path d="M0 2c3-3 3 3 6 0s3 3 6 0v3c-3 3-3-3-6 0s-3-3-6 0zM0 8c3-3 3 3 6 0s3 3 6 0v3c-3 3-3-3-6 0s-3-3-6 0z" fill="#fff" />
  ),
  brasilia: <path d="M0 0h6a6 6 0 0 1-6 6zM12 12H6a6 6 0 0 1 6-6z" fill="#fff" />,
};

/** Definições compartilhadas pelos padrões. Montado uma vez na raiz da página. */
export function MotifDefs() {
  const { floor } = usePreferences();
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        {Object.entries(MOTIFS).map(([id, drawing]) => (
          <pattern key={id} id={`motivo-${id}`} width="12" height="12" patternUnits="userSpaceOnUse">
            {drawing}
          </pattern>
        ))}
        <FloorPattern id="motivo-calcada" floor={floor} />
        <linearGradient id="ceu" x2="0" y2="1">
          <stop offset="0.1" stopColor="#1a45c2" />
          <stop offset="0.8" stopColor="#2857dd" />
        </linearGradient>
      </defs>
    </svg>
  );
}

interface MotifFillProps {
  groupId: string;
  /** Zero deixa só a cor, para quando há construções por cima. */
  opacity?: number;
  scale?: number;
}

/**
 * Preenche o contêiner (posicionado) com a cor e o motivo do grupo. O contêiner já tem essa mesma cor
 * de fundo; ela se repete aqui porque o modo escuro do Samsung Internet deforma o `background` do CSS
 * (amarelo vira marrom) e mantém o matiz do SVG.
 */
export function MotifFill({ groupId, opacity = 0.42, scale = 1 }: MotifFillProps) {
  return (
    <svg className="absolute inset-0 size-full" aria-hidden="true">
      <rect width="100%" height="100%" fill={GROUP_COLORS[groupId]} />
      <g className={opacity > 0 ? 'motivo' : undefined} transform={`scale(${scale})`} opacity={opacity}>
        <rect width={`${100 / scale}%`} height={`${100 / scale}%`} fill={`url(#motivo-${groupId})`} />
      </g>
    </svg>
  );
}
