import { tradeFees } from '@rota/game-engine';
import { formatMoney, type GameAction, type Trade } from '@rota/shared';
import { Handshake } from 'lucide-react';
import { useState } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { listSide } from '../history/describeEvent';
import { EstimateNote } from './EstimateNote';
import { GroupNotice } from './GroupNotice';
import type { TradeDraft } from './TradeBuilder';
import { hasMortgaged, referenceValue } from './tradeValue';

/** Propostas abertas que envolvem o jogador: recebidas pedem resposta, enviadas podem ser canceladas. */
export function TradeOffers({ onCounter }: { onCounter: (draft: TradeDraft) => void }) {
  const game = useGame();
  const myId = useMyId();
  const mine = game.trades.filter((trade) => trade.toId === myId || trade.fromId === myId);
  if (mine.length === 0) return null;
  return (
    <ul className="space-y-2" aria-label="Propostas abertas">
      {mine.map((trade) => (
        <li key={trade.id}>
          {trade.toId === myId ? <Incoming trade={trade} onCounter={onCounter} /> : <Outgoing trade={trade} />}
        </li>
      ))}
    </ul>
  );
}

/** Uma proposta só recebe uma resposta: depois de aceita pelo servidor, o cartão trava até sair da tela. */
function useAnswer(): { locked: boolean; answer: (action: GameAction) => void } {
  const { pending, run } = useAsync();
  const [isAnswered, setIsAnswered] = useState(false);
  return {
    locked: pending || isAnswered,
    answer: (action) => run(async () => setIsAnswered(await act(action))),
  };
}

function Incoming({ trade, onCounter }: { trade: Trade; onCounter: (draft: TradeDraft) => void }) {
  const game = useGame();
  const { locked, answer } = useAnswer();
  const [aware, setAware] = useState(false);
  const from = game.players[trade.fromId]!;
  const needsAck = hasMortgaged(game, trade.offer);
  const difference = referenceValue(game, trade.offer) - referenceValue(game, trade.request);
  const inAuction = game.phase === 'AUCTION';

  return (
    <article className="aparecer sobre-papel rounded-lg border-2 border-ouro bg-papel p-3 text-sm leading-snug text-tinta">
      <p className="flex items-center gap-2 text-base font-extrabold">
        <PawnIcon pawn={from.pawn} color={from.color} className="size-8" />
        {from.name} quer negociar
      </p>
      <dl className="mt-2 space-y-1">
        <div>
          <dt className="inline text-tinta-media">Você recebe </dt>
          <dd className="inline font-bold">{listSide(trade.offer)}</dd>
        </div>
        <div>
          <dt className="inline text-tinta-media">Você entrega </dt>
          <dd className="inline font-bold">{listSide(trade.request)}</dd>
        </div>
      </dl>
      <p className="mt-1 text-tinta-media">
        {difference === 0
          ? 'Os dois lados valem o mesmo pelo preço de tabela.'
          : `Pelo preço de tabela, ${formatMoney(Math.abs(difference))} ${difference > 0 ? 'a seu favor' : `a favor de ${from.name}`}.`}
      </p>
      <EstimateNote game={game} terms={trade} myId={trade.toId} />
      <GroupNotice game={game} terms={trade} myId={trade.toId} />
      {needsAck && (
        <label className="mt-2 flex items-start gap-2 font-semibold toque:min-h-11">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-cobalto toque:size-5"
            checked={aware}
            onChange={(event) => setAware(event.target.checked)}
          />
          <span>
            Aceito receber título hipotecado, com taxa de {formatMoney(tradeFees(game, trade.offer))} agora e resgate por
            minha conta.
          </span>
        </label>
      )}
      <div className="mt-3 flex flex-wrap gap-2 toque:gap-3">
        {/* Uma troca não tem volta, e a proposta seguinte sobe para o lugar desta: o clique duplo aceitaria as duas. */}
        <ConfirmTap
          className="botao botao-esmeralda botao-compacto"
          disabled={locked || inAuction || (needsAck && !aware)}
          onConfirm={() => answer({ type: 'ACCEPT_TRADE', tradeId: trade.id, acknowledgeMortgages: aware })}
        >
          Aceitar
        </ConfirmTap>
        <button
          type="button"
          className="botao botao-papel botao-compacto"
          disabled={locked}
          onClick={() => answer({ type: 'DECLINE_TRADE', tradeId: trade.id })}
        >
          Recusar
        </button>
        <button
          type="button"
          className="botao botao-papel botao-compacto"
          disabled={locked || inAuction}
          onClick={() => onCounter({ toId: trade.fromId, offer: trade.request, request: trade.offer, replyTo: trade.id })}
        >
          Contrapropor
        </button>
      </div>
    </article>
  );
}

function Outgoing({ trade }: { trade: Trade }) {
  const game = useGame();
  const { locked, answer } = useAnswer();
  return (
    <article className="flex items-center gap-3 rounded-lg bg-mesa-alta p-3 text-sm leading-snug">
      <Handshake className="size-5 shrink-0 text-ouro" aria-hidden="true" />
      <p className="flex-1">
        Aguardando {game.players[trade.toId]!.name}: {listSide(trade.offer)} por {listSide(trade.request)}.
      </p>
      <button
        type="button"
        className="botao botao-mesa botao-compacto"
        disabled={locked}
        onClick={() => answer({ type: 'CANCEL_TRADE', tradeId: trade.id })}
      >
        Cancelar
      </button>
    </article>
  );
}
