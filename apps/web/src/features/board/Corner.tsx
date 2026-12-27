import type { BoardSpace } from '@rota/shared';
import { LongBunting } from './FestivalBadge';

const ink = { stroke: '#14213d', strokeWidth: 3, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

/** Ilustrações dos cantos, em 64 x 64. */
function StartArt() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...ink}>
      <circle cx="32" cy="32" r="25" fill="#fffdf7" />
      <path d="M14 26h20v-9l17 15-17 15v-9H14z" fill="#cf3d25" />
    </svg>
  );
}

function SquareArt() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...ink}>
      <path d="M29 30h6v24h-6z" fill="#a84a2b" />
      <path d="M32 5c9 0 13 6 12 11 7 1 9 13 0 16-6 3-18 3-24 0-9-3-7-15 0-16-1-5 3-11 12-11z" fill="#2f9d63" />
      <path d="M6 43h18M40 43h18M6 48h18M40 48h18M9 48v8M21 48v8M43 48v8M55 48v8" fill="none" />
      <path d="M4 57h56" />
    </svg>
  );
}

function SirenArt() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...ink}>
      <path d="M18 44V32a14 14 0 0 1 28 0v12z" fill="#cf3d25" />
      <path d="M12 44h40v11H12z" fill="#fffdf7" />
      <path d="M32 5v7M10 15l5 5M54 15l-5 5M5 32h6M53 32h6" fill="none" />
      <path d="M32 26v10" stroke="#fffdf7" />
    </svg>
  );
}

/** As grades da cela, para a faixa do celular e a janela da casa. No tabuleiro ela é desenhada na própria casa. */
function CellArt() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...ink}>
      <path d="M12 10h40v44H12z" fill="#c9d6ee" />
      <path d="M22 10v44M32 10v44M42 10v44M12 22h40M12 42h40" fill="none" />
    </svg>
  );
}

/** O desenho de um canto sozinho, ou null para as outras casas. */
export function CornerArt({ kind }: { kind: BoardSpace['kind'] }) {
  switch (kind) {
    case 'START':
      return <StartArt />;
    case 'JAIL':
      return <CellArt />;
    case 'FREE':
      return <SquareArt />;
    case 'GO_TO_JAIL':
      return <SirenArt />;
    default:
      return null;
  }
}

export function CornerContent({ space, isFestive }: { space: BoardSpace; isFestive: boolean }) {
  switch (space.kind) {
    case 'START':
      return (
        <>
          <StartArt />
          <span className="tile-nome">{space.name}</span>
        </>
      );
    case 'JAIL':
      return (
        <>
          <span className="visita-nome">Só visita</span>
          <span className="cela">
            <span className="cela-grades" />
            <span className="cela-nome">{space.name}</span>
          </span>
        </>
      );
    case 'FREE':
      return (
        <>
          {isFestive && <LongBunting className="praca-varal" />}
          <SquareArt />
          <span className="tile-nome">{space.name}</span>
        </>
      );
    default:
      return (
        <>
          <SirenArt />
          <span className="tile-nome">{space.name}</span>
        </>
      );
  }
}
