import { tradeEstimate } from '@rota/game-engine';
import { formatMoney, type GameView, type PlayerId, type Trade } from '@rota/shared';
import { Scale } from 'lucide-react';
import { estimateFor } from './tradeValue';

interface EstimateNoteProps {
  game: GameView;
  terms: Pick<Trade, 'fromId' | 'toId' | 'offer' | 'request'>;
  myId: PlayerId;
}

/** Uma ideia do equilíbrio da troca. Só informa: nenhuma proposta deixa de ser enviada ou aceita por causa dela. */
export function EstimateNote({ game, terms, myId }: EstimateNoteProps) {
  const { fromId, toId } = terms;
  const { given, received, verdict } = estimateFor(tradeEstimate(game, terms), terms, myId, game.players[fromId === myId ? toId : fromId]!.name);
  return (
    <p className="mt-1.5 flex items-start gap-1.5" data-estimativa>
      <Scale className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        Estimativa: <strong>{verdict}</strong>. Você entrega cerca de <span className="dinheiro">{formatMoney(given)}</span> e recebe{' '}
        <span className="dinheiro">{formatMoney(received)}</span>.
      </span>
    </p>
  );
}
