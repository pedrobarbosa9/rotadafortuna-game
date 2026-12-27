import { getCard } from '@rota/game-engine';
import type { PlayerId } from '@rota/shared';
import { useGame, useIsReplay, useMyId } from '../../hooks/useGame';
import { skipPause } from '../../services/presenter';
import { CARD_ART } from './cardArt';
import { DECK_COLORS, DECK_ICONS, DECK_NAMES } from '../board/spaceIcons';

/** A carta aparece para todos; cada um pode dispensar a própria leitura. */
export function CardReveal({ cardId, playerId }: { cardId: string; playerId: PlayerId }) {
  const { players } = useGame();
  const myId = useMyId();
  const isReplay = useIsReplay();
  const card = getCard(cardId);
  const Icon = DECK_ICONS[card.deck];
  const Art = CARD_ART[card.id];
  return (
    <div className="carta-virar sobre-papel w-72 max-w-full overflow-hidden rounded-xl border-2 border-tinta bg-papel text-tinta">
      {/* Em tela baixa fica só o nome do baralho: ali o texto e o botão precisam do lugar. */}
      <div className="relative h-26 overflow-hidden [@media(max-height:34rem)]:h-auto" style={{ background: DECK_COLORS[card.deck] }}>
        <div className="raios absolute inset-0 [--raios-cor:rgb(255_255_255/0.09)] [--raios-y:64%]" aria-hidden="true" />
        <p className="relative flex items-center gap-2 px-4 py-2 font-bold text-white">
          <Icon className="size-5" aria-hidden="true" />
          {DECK_NAMES[card.deck]}
        </p>
        {Art && (
          // Duas impressões fora de registro, como em um cartaz de feira.
          <span className="absolute inset-x-0 bottom-2.5 grid place-items-center [@media(max-height:34rem)]:hidden" aria-hidden="true">
            <Art className="size-15 translate-x-[3px] translate-y-[3px] text-tinta [grid-area:1/1]" strokeWidth={2.2} />
            <Art className="relative size-15 text-papel [grid-area:1/1]" strokeWidth={1.8} />
          </span>
        )}
      </div>
      <div className="px-4 pt-3 pb-4 text-center">
        <h3 className="text-xl leading-tight font-extrabold">{card.name}</h3>
        <p className="mt-2 leading-snug text-balance">{card.text}</p>
        {isReplay ? (
          <p className="mt-2 text-sm text-tinta-media">Carta de {players[playerId]?.name}</p>
        ) : (
          <button type="button" className="botao botao-papel botao-compacto mt-4" onClick={skipPause}>
            {playerId === myId ? 'Entendi' : `Carta de ${players[playerId]?.name}. Continuar`}
          </button>
        )}
      </div>
    </div>
  );
}
