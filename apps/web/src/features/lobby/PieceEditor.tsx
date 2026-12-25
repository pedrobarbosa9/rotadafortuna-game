import { NAME_MAX_LENGTH, PAWNS, PLAYER_COLORS, type RoomPlayerView } from '@rota/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { COLOR_NAMES, PAWN_NAMES, PLAYER_HEX } from '../../components/art/palette';
import { useAsync } from '../../hooks/useAsync';
import { updatePlayer } from '../../services/client';

/** Apelido, peão e cor. O que outra pessoa já escolheu aparece ocupado. */
export function PieceEditor({ me, others }: { me: RoomPlayerView; others: RoomPlayerView[] }) {
  const { pending, run } = useAsync();
  const [name, setName] = useState(me.name);
  const isRenamed = name.trim() !== me.name && name.trim().length > 1;

  return (
    <section className="sobre-papel rounded-xl bg-papel p-5 text-tinta">
      <h2 className="text-xl font-extrabold">Sua peça</h2>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (isRenamed) run(() => updatePlayer({ name }));
        }}
      >
        <label htmlFor="apelido-lobby" className="sr-only">
          Apelido
        </label>
        <input
          id="apelido-lobby"
          className="campo"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="botao botao-papel shrink-0" disabled={!isRenamed || pending}>
          Trocar
        </button>
      </form>

      <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6" role="group" aria-label="Peão">
        {PAWNS.map((pawn) => {
          const takenBy = others.find((player) => player.pawn === pawn);
          const isMine = me.pawn === pawn;
          return (
            <button
              key={pawn}
              type="button"
              aria-pressed={isMine}
              aria-label={`${PAWN_NAMES[pawn]}${takenBy ? `, escolhido por ${takenBy.name}` : ''}`}
              disabled={pending || Boolean(takenBy)}
              onClick={() => run(() => updatePlayer({ pawn }))}
              className={`flex flex-col items-center rounded-lg border-2 px-1 pt-2 pb-1 text-xs leading-tight font-semibold ${
                isMine ? 'border-tinta bg-ouro/40' : 'border-papel-sombra hover:border-tinta'
              } disabled:bg-papel-sombra disabled:text-tinta-media [&:disabled>svg]:opacity-35`}
            >
              <PawnIcon pawn={pawn} color={me.color} className="size-12" />
              {PAWN_NAMES[pawn]}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap justify-between gap-1.5 sm:justify-start sm:gap-2.5" role="group" aria-label="Cor">
        {PLAYER_COLORS.map((color) => {
          const takenBy = others.find((player) => player.color === color);
          const isMine = me.color === color;
          return (
            <button
              key={color}
              type="button"
              aria-pressed={isMine}
              aria-label={`${COLOR_NAMES[color]}${takenBy ? `, escolhida por ${takenBy.name}` : ''}`}
              title={COLOR_NAMES[color]}
              disabled={pending || Boolean(takenBy)}
              onClick={() => run(() => updatePlayer({ color }))}
              className={`grid size-11 place-items-center rounded-full border-2 ${
                isMine ? 'border-tinta' : 'border-transparent hover:border-tinta'
              } disabled:opacity-25`}
              style={{ background: PLAYER_HEX[color] }}
            >
              {isMine && <Check className="size-5" strokeWidth={3} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
