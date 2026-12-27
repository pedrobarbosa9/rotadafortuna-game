import type { ReactNode } from 'react';
import { GROUP_COLORS } from './palette';

interface Landmark {
  /** O marco em si, com o chão na altura 430 do cartão-postal. */
  body: ReactNode;
  /** Portas, faixas e janelas: o que o faz ser reconhecido de perto. */
  details?: ReactNode;
  /** O que fica por trás dele. */
  back?: ReactNode;
  /** O recorte, para mostrá-lo sozinho. */
  viewBox: string;
}

/** Uma araucária, com a copa virada para cima. */
function Araucaria({ x, height }: { x: number; height: number }) {
  const top = 430 - height;
  return (
    <path
      d={`M${x - 2} 430V${top + 8}h4V430zM${x - 24} ${top}c2 9 12 14 24 14s22-5 24-14c-5 5-12 6-17 5-1-4-4-6-7-6s-6 2-7 6c-5 1-12 0-17-5zM${x - 13} ${top + 20}c3 6 8 8 13 8s10-2 13-8c-4 3-22 3-26 0z`}
    />
  );
}

/** Um marco de cada grupo, nas posições do cartão-postal do tabuleiro (`Panorama`). As escrituras recortam o da cidade delas. */
export const LANDMARKS: Readonly<Record<string, Landmark>> = {
  // O mercado do Ver-o-Peso.
  belem: {
    body: <path d="M6 430v-30h8v-14l6-16 6 16v14h16v-10l8-8 8 8v10h14v-14l6-16 6 16v44z" />,
    details: <path d="M46 430v-12a4 4 0 0 1 8 0v12zM26 412h6v7h-6zM66 412h6v7h-6z" />,
    viewBox: '4 366 86 64',
  },
  // O farol.
  salvador: {
    body: <path d="M100 430v-16h10l4-74h16l4 74h12v16zM112 338v-5h20v5zM115 331v-11h14v11zM114 319c1-7 4-11 8-11s7 4 8 11z" />,
    details: <path d="M112 372h20l1 12h-22zM110 396h24l1 12h-26z" />,
    viewBox: '96 304 54 126',
  },
  // A igreja de Olinda.
  'recife-olinda': {
    body: <path d="M168 430v-66h2c0-8 3-13 6-15 3 2 6 7 6 15h2v12c5-1 8-5 12-12 4 7 7 11 12 12v-12h2c0-8 3-13 6-15 3 2 6 7 6 15h2v66zM224 430v-27l10-9 10 9v27z" />,
    details: <path d="M191 430v-18a5 5 0 0 1 10 0v18zM173 374h6v9h-6zM213 374h6v9h-6zM231 414h6v9h-6z" />,
    viewBox: '164 346 84 84',
  },
  // Os coqueiros se dobram com o vento.
  'fortaleza-natal': {
    body: (
      <path d="M278 430c2-26 0-44-7-60l4-2c8 17 10 36 8 62zM272 369c-9-7-20-6-27 4 9-3 17-3 24 0-8 1-13 6-15 15 5-6 11-9 18-11 0 7 2 12 7 17 0-7 0-13-2-18 7 1 12 5 15 11 0-9-4-15-11-18 7-2 13-1 19 3-5-9-16-13-28-3z" />
    ),
    viewBox: '240 358 66 72',
  },
  // A capela da Pampulha.
  'belo-horizonte': {
    body: <path d="M306 430c1-16 5-25 11-25s10 9 11 25zM326 430c1-30 8-46 17-46s16 16 17 46zM358 430c1-14 4-21 9-21s8 7 9 21zM298 430v-46h5v46z" />,
    details: <path d="M338 430v-22a5 5 0 0 1 10 0v22z" />,
    viewBox: '294 380 86 50',
  },
  sul: {
    body: (
      <>
        <Araucaria x={404} height={92} />
        <Araucaria x={434} height={66} />
      </>
    ),
    viewBox: '378 336 84 94',
  },
  // O MASP, com o Pão de Açúcar ao fundo.
  'rio-sp': {
    body: <path d="M456 382h68v18h-68zM462 400h7v30h-7zM511 400h7v30h-7z" />,
    details: <path d="M460 387h60v3h-60zM460 393h60v3h-60z" />,
    back: <path d="M424 430c16-10 20-26 28-62 7-32 16-52 30-52 15 0 24 22 32 54 5 20 10 30 20 34 6 8 10 16 14 26z" />,
    viewBox: '426 312 134 118',
  },
  // O Congresso.
  brasilia: {
    body: <path d="M532 430v-10h66v10zM558 420v-82h7v82zM568 420v-82h7v82zM565 382h3v7h-3zM535 420c1-9 6-14 11-14s10 5 11 14zM578 407h20c-1 8-5 13-10 13s-9-5-10-13z" />,
    viewBox: '528 334 74 96',
  },
};

/** O marco da cidade, em sombras da cor do grupo, apoiado no canto de baixo à direita da caixa. */
export function LandmarkArt({ groupId, className }: { groupId: string; className: string }) {
  const landmark = LANDMARKS[groupId];
  const color = GROUP_COLORS[groupId];
  if (!landmark || !color) return null;
  const { body, details, back, viewBox } = landmark;
  return (
    <svg viewBox={viewBox} preserveAspectRatio="xMaxYMax meet" className={className} aria-hidden="true">
      <g fill={`color-mix(in srgb, ${color} 72%, #0f1b33)`}>{back}</g>
      <g fill={`color-mix(in srgb, ${color} 38%, #0f1b33)`}>{body}</g>
      <g fill={color}>{details}</g>
    </svg>
  );
}
