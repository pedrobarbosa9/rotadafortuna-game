import { formatMoneyShort, type BoardSpace, type Money } from '@rota/shared';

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

export function CornerContent({ space, amount }: { space: BoardSpace; amount: Money | null }) {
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
          <SquareArt />
          <span className="tile-nome">{space.name}</span>
          {amount !== null && amount > 0 && <span className="tile-premio">{formatMoneyShort(amount)}</span>}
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
