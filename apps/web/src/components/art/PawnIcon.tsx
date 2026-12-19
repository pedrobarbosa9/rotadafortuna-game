import type { Pawn, PlayerColor } from '@rota/shared';
import type { ReactNode } from 'react';
import { PLAYER_HEX } from './palette';

const INK = '#14213d';

/** Silhuetas originais em 48 x 48, apoiadas no mesmo pedestal de peça de tabuleiro. */
const SHAPES: Record<Pawn, ReactNode> = {
  capivara: (
    <>
      <path d="M9 36V26c0-6 5-9 12-9h4c1-5 4-8 9-8 5 0 8 2 8 6v4c0 4-3 6-7 6h-1l-1 11h-5l-1-5H17l-1 5z" />
      <path d="M30 10l1-3 3 2" />
      <circle cx="36" cy="14" r="1.200" fill={INK} stroke="none" />
      <path d="M40 18.500h2" />
    </>
  ),
  jangada: (
    <>
      <path d="M22 5c10 5 15 13 16 23H22z" fill="#fffdf7" />
      <path d="M22 4v29" />
      <path d="M6 30h36c-1 4-3 6-6 6H13c-4 0-6-2-7-6z" />
    </>
  ),
  pipa: (
    <>
      <path d="M24 3l13 14-13 18L11 17z" />
      <path d="M24 3v32M11 17h26" />
      <path d="M24 3l13 14H24z" fill="#fffdf7" />
      <path d="M24 35c-4 1 3 2 0 4" />
    </>
  ),
  filtro: (
    <>
      <path d="M21 4h6v3h-6z" />
      <path d="M14 7h20v4H14z" />
      <path d="M15 11h18l-1 11H16z" />
      <path d="M14 22h20l-1 15H15z" />
      <path d="M22 31h4v3h-4z" fill="#fffdf7" />
    </>
  ),
  bonde: (
    <>
      <path d="M19 8l5-4 5 4" fill="none" />
      <path d="M10 8h28v5H10z" />
      <path d="M11 13h26v19H11z" />
      <path d="M14 16h6v7h-6zM28 16h6v7h-6zM22 16h4v7h-4z" fill="#fffdf7" />
      <circle cx="17" cy="34" r="3" fill={INK} />
      <circle cx="31" cy="34" r="3" fill={INK} />
    </>
  ),
  tucano: (
    <>
      <path d="M17 37c-5-7-6-15-4-21 2-5 6-8 10-8 5 0 8 4 8 8 0 3-1 5-3 7 2 5 1 10-2 14z" />
      <path d="M27 10c9-3 16 1 17 8-5-2-10-1-15 1 1-3 0-6-2-9z" fill="#fffdf7" />
      <circle cx="23" cy="14" r="2.600" fill="#fffdf7" />
      <circle cx="23.500" cy="14" r="1" fill={INK} stroke="none" />
    </>
  ),
};

interface PawnIconProps {
  pawn: Pawn;
  color: PlayerColor;
  className?: string;
  /** Sem pedestal, para etiquetas pequenas. */
  bare?: boolean;
  title?: string;
}

export function PawnIcon({ pawn, color, className, bare = false, title }: PawnIconProps) {
  return (
    <svg
      viewBox={bare ? '4 2 42 38' : '0 0 48 48'}
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g fill={PLAYER_HEX[color]} stroke={INK} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        {SHAPES[pawn]}
        {!bare && <path d="M11 37h26l4 8H7z" />}
      </g>
    </svg>
  );
}
