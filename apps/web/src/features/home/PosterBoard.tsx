import { PAWNS, PLAYER_COLORS } from '@rota/shared';
import { Board } from '../board/Board';
import { Dice } from '../board/Dice';
import type { BoardPlayer } from '../board/PawnLayer';

/** Vitrine da página inicial: o tabuleiro de verdade, sem partida, visto em perspectiva. */
const SHOWN = PAWNS.slice(0, PLAYER_COLORS.length);
const PLAYERS: BoardPlayer[] = SHOWN.map((pawn, i) => ({
  id: pawn,
  name: pawn,
  pawn,
  color: PLAYER_COLORS[i]!,
  jailed: false,
}));
const POSITIONS = Object.fromEntries(SHOWN.map((pawn, i) => [pawn, [0, 3, 37, 34, 31, 7][i]!]));

export function PosterBoard() {
  return (
    <div aria-hidden="true" className="pointer-events-none [perspective:1600px]">
      <div className="[transform:rotateX(46deg)_rotateZ(-32deg)]">
        <Board players={PLAYERS} positions={POSITIONS}>
          <div className="absolute top-[34%] left-[30%]">
            <Dice values={[6, 5]} rolling={false} rollId={0} size="7.5rem" />
          </div>
        </Board>
      </div>
    </div>
  );
}
