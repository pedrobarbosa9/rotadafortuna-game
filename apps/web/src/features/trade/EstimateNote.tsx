import { tradeEstimate } from '@rota/game-engine';
import type { GameView, PlayerId, Trade } from '@rota/shared';
import { Scale } from 'lucide-react';
import { estimateText } from './tradeValue';

interface EstimateNoteProps {
  game: GameView;
  terms: Pick<Trade, 'fromId' | 'toId' | 'offer' | 'request'>;
  myId: PlayerId;
}

/** Uma ideia do equilíbrio da troca. Só informa: nenhuma proposta deixa de ser enviada ou aceita por causa dela. */
export function EstimateNote({ game, terms, myId }: EstimateNoteProps) {
  return (
    <p className="mt-1.5 flex items-start gap-1.5" data-estimativa>
      <Scale className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{estimateText(tradeEstimate(game, terms), terms, myId)}</span>
    </p>
  );
}
