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
  jacare: (
    <>
      <path d="M3 16c1 7 4 10 9 9 4-4 9-5 14-4 2-5 7-6 10-2l8 2c3 1 3 5 0 6l-12 2-2 8h-6l1-5h-7l-1 5h-6l1-6C5 30 2 25 3 16z" />
      <path d="M12 25l2-5 4 3 3-4 5 2" />
      <path d="M33 28.500l2 3.500 2-4 2 3 2-3.500" fill="#fffdf7" />
      <circle cx="32" cy="20.500" r="1.500" fill={INK} stroke="none" />
    </>
  ),
  caju: (
    <>
      <path d="M24 9c8 0 12 5 11 11-1 5-5 6-5 10H18c0-4-4-5-5-10C12 14 16 9 24 9z" />
      <path d="M17 31c0-3 4-3 7-2 4-2 8 0 7 4-1 5-12 6-14 1-1-1 0-2 0-3z" fill="#fffdf7" />
      <path d="M24 9c0-3 1-5 3-6M24 7c-3-3-7-3-9-1 2 3 6 4 9 1z" />
    </>
  ),
  violao: (
    <>
      <path d="M21.500 3h5v15h-5z" fill="#fffdf7" />
      <path d="M24 14c5 0 8 2 8 5s-2 3-2 5 4 3 4 7-4 6-10 6-10-2-10-6 4-5 4-7-2-2-2-5 3-5 8-5z" />
      <circle cx="24" cy="23" r="3.200" fill={INK} />
      <path d="M19 31h10" />
    </>
  ),
  cafe: (
    <>
      <path d="M17 12c-3-3 3-5 0-9M25 12c-3-3 3-5 0-9" fill="none" />
      <path d="M34 19c7-2 9 9-1 10" fill="none" />
      <path d="M9 16h26c0 9-2 15-6 18H15c-4-3-6-9-6-18z" />
      <path d="M9 16h26l-.500 4H9.500z" fill="#fffdf7" />
    </>
  ),
  bola: (
    <>
      <circle cx="24" cy="21" r="16" />
      <path d="M24 14l7 5-2.500 8h-9L17 19z" fill="#fffdf7" />
      <path d="M24 14V5M31 19l8-3M28.500 27l5 7M19.500 27l-5 7M17 19l-8-3" fill="none" />
    </>
  ),
  coco: (
    <>
      <path d="M27 14l6-11 6 2" fill="none" />
      <path d="M10 22c0-7 6-11 14-11s14 4 14 11c0 9-6 15-14 15S10 31 10 22z" />
      <path d="M14 15c3-3 6-4 10-4s7 1 10 4c-3 3-6 4-10 4s-7-1-10-4z" fill="#fffdf7" />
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
