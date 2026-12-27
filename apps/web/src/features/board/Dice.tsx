import type { PlayerColor } from '@rota/shared';
import type { CSSProperties } from 'react';
import { PLAYER_HEX } from '../../components/art/palette';

type Face = 1 | 2 | 3 | 4 | 5 | 6;

/** Posição de cada face no cubo e a rotação que a traz para a frente. */
const FACES: Record<Face, { place: string; rx: number; ry: number }> = {
  1: { place: 'rotateY(0deg)', rx: 0, ry: 0 },
  2: { place: 'rotateX(-90deg)', rx: 90, ry: 0 },
  3: { place: 'rotateY(90deg)', rx: 0, ry: -90 },
  4: { place: 'rotateY(-90deg)', rx: 0, ry: 90 },
  5: { place: 'rotateX(90deg)', rx: -90, ry: 0 },
  6: { place: 'rotateY(180deg)', rx: 0, ry: 180 },
};

/** Células 1 a 9 da grade 3 x 3 que recebem ponto. */
const PIPS: Record<Face, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

function Die({ value, rollId, turns }: { value: Face; rollId: number; turns: number }) {
  const { rx, ry } = FACES[value];
  // Cada rolagem acrescenta voltas inteiras: gira bastante e sempre pousa na face oficial.
  const spin = rollId * turns * 360;
  const style = { '--rx': `${rx + spin}deg`, '--ry': `${ry + spin}deg` } as CSSProperties;
  return (
    <div className="dado-cena">
      <div className="dado" style={style}>
        {(Object.keys(FACES) as unknown as Face[]).map((face) => (
          <div
            key={face}
            className="dado-face"
            data-face={face}
            style={{ transform: `${FACES[face].place} translateZ(calc(var(--lado) / 2))` }}
          >
            {PIPS[face].map((cell) => (
              <i key={cell} style={{ gridArea: `${Math.ceil(cell / 3)} / ${((cell - 1) % 3) + 1}` }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface DiceProps {
  values: [number, number] | null;
  rolling: boolean;
  rollId: number;
  size?: string;
  /** Resultado de um turno anterior: continua na mesa, apagado. */
  faded?: boolean;
  /** A cor de quem os lança. Sem ela, são brancos. */
  color?: PlayerColor;
}

/** O corpo na cor da pessoa e os pontos escuros, que se leem em todas as seis. */
function paint(color: PlayerColor | undefined): Record<string, string> {
  if (!color) return {};
  const body = PLAYER_HEX[color];
  return {
    '--dado': body,
    '--dado-claro': `color-mix(in oklab, ${body} 86%, white)`,
    '--dado-borda': `color-mix(in oklab, ${body} 78%, black)`,
    '--dado-um': 'var(--color-tinta)',
  };
}

export function Dice({ values, rolling, rollId, size = '3rem', faded = false, color }: DiceProps) {
  const [first, second] = (values ?? [6, 1]) as [Face, Face];
  const label = values && !rolling ? `Dados: ${first} e ${second}, soma ${first + second}` : 'Dados';
  return (
    <div
      role="img"
      aria-label={label}
      data-dados={values && !rolling && !faded ? `${first}+${second}` : ''}
      className={`flex items-center transition-opacity ${faded ? 'opacity-45' : ''}`}
      style={{ '--lado': size, gap: `calc(${size} * 0.55)`, ...paint(color) } as CSSProperties}
    >
      <Die value={first} rollId={rollId} turns={2} />
      <Die value={second} rollId={rollId} turns={1} />
    </div>
  );
}
