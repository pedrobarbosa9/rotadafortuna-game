import { getCard } from '@rota/game-engine';
import type { PlayerId } from '@rota/shared';
import { useGame, useIsReplay, useMyId } from '../../hooks/useGame';
import { skipPause } from '../../services/presenter';
import { DECK_COLORS, DECK_ICONS, DECK_NAMES } from '../board/spaceIcons';

/** A carta aparece para todos; cada um pode dispensar a própria leitura. */
export function CardReveal({ cardId, playerId }: { cardId: string; playerId: PlayerId }) {
  const { players } = useGame();
  const myId = useMyId();
  const isReplay = useIsReplay();
  const card = getCard(cardId);
  const Icon = DECK_ICONS[card.deck];
  return (
    <div className="carta-virar sobre-papel w-72 max-w-full overflow-hidden rounded-xl border-2 border-tinta bg-papel text-tinta">
      <div
        className="flex items-center gap-2 px-4 py-2 font-bold text-white"
        style={{ background: DECK_COLORS[card.deck] }}
      >
        <Icon className="size-5" aria-hidden="true" />
        {DECK_NAMES[card.deck]}
      </div>
      <div className="px-4 pt-3 pb-4 text-center">
        <h3 className="text-xl leading-tight font-extrabold">{card.name}</h3>
        <p className="mt-2 leading-snug">{card.text.replaceAll('CR$ ', 'CR$\u00a0')}</p>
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
