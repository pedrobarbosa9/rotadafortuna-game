import type { ReactNode } from 'react';
import type { Floor } from '../../services/preferences';

/** Um tom abaixo do azul da mesa: o piso se percebe, e não disputa atenção com o que está em cima dele. */
export const FLOOR_INK = '#173da8';

interface FloorArt {
  name: string;
  width: number;
  height: number;
  drawing: ReactNode;
}

/** Calçadas brasileiras, redesenhadas em um ladrilho que se repete. */
export const FLOOR_ART: Record<Floor, FloorArt> = {
  copacabana: {
    name: 'Copacabana',
    width: 96,
    height: 40,
    drawing: <path d="M0 8c16 0 16-10 48-10S80 8 96 8v18c-16 0-16-10-48-10S16 26 0 26z" />,
  },
  ipanema: {
    name: 'Ipanema',
    width: 128,
    height: 128,
    drawing: (
      <path
        fillRule="evenodd"
        d="M32 6a26 26 0 1 1 0 52 26 26 0 0 1 0-52zm0 13a13 13 0 1 0 0 26 13 13 0 0 0 0-26zM96 70a26 26 0 1 1 0 52 26 26 0 0 1 0-52zm0 13a13 13 0 1 0 0 26 13 13 0 0 0 0-26zM70 6h52v52H70zm15 15v22h22V21zM6 70h52v52H6zm15 15v22h22V85z"
      />
    ),
  },
  'sao-paulo': {
    name: 'São Paulo',
    width: 112,
    height: 112,
    drawing: <path d="M0 0h37v19l19 18h19V0h18v37l19 19v19H75L56 93v19H37V75L19 56H0z" />,
  },
  curitiba: {
    name: 'Curitiba',
    width: 120,
    height: 120,
    drawing: [
      [30, 30],
      [90, 90],
    ].flatMap(([x, y]) =>
      [0, 60, 120, 180, 240, 300].map((turn) => (
        <path key={`${x}-${turn}`} transform={`translate(${x} ${y}) rotate(${turn})`} d="M0-5c7-6 8-16 0-26-8 10-7 20 0 26z" />
      )),
    ),
  },
  liso: { name: 'Liso', width: 10, height: 10, drawing: null },
};

/** O piso que o centro da mesa, a vitrine e a tela de fim usam, conforme a preferência deste aparelho. */
export function FloorPattern({ id, floor }: { id: string; floor: Floor }) {
  const { width, height, drawing } = FLOOR_ART[floor];
  return (
    <pattern id={id} width={width} height={height} patternUnits="userSpaceOnUse">
      <g fill={FLOOR_INK}>{drawing}</g>
    </pattern>
  );
}
