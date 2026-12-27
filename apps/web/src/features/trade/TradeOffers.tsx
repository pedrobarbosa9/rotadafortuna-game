import { getCard, getTitle, tradeFees } from '@rota/game-engine';
import { formatMoney, type GameAction, type Trade, type TradeSide } from '@rota/shared';
import { Handshake } from 'lucide-react';
import { useState } from 'react';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS } from '../../components/art/palette';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { CompanyIcon } from '../board/spaceIcons';
import { listSide } from '../history/describeEvent';
import { DeedLink } from '../titles/DeedLink';
import { GroupNotice } from './GroupNotice';
import type { TradeDraft } from './TradeBuilder';
import { hasMortgaged } from './tradeValue';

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
  const inAuction = game.phase === 'AUCTION';

  return (
    <article className="aparecer sobre-papel rounded-lg border-2 border-ouro bg-papel p-3 text-sm leading-snug text-tinta">
      <p className="flex items-center gap-2 text-base font-extrabold">
        <PawnIcon pawn={from.pawn} color={from.color} className="size-8" />
        {from.name} quer negociar
      </p>
      <dl className="mt-2 grid grid-cols-2 divide-x-2 divide-papel-sombra border-y-2 border-papel-sombra py-1.5">
        <SideList heading="Você recebe" side={trade.offer} />
        <SideList heading="Você entrega" side={trade.request} />
      </dl>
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

/** O que muda de mãos em um lado, um item por linha: é o que a pessoa precisa conferir antes de aceitar. */
function SideList({ heading, side }: { heading: string; side: TradeSide }) {
  const { properties } = useGame();
  return (
    <div className="px-2 first:pl-0 last:pr-0">
      <dt className="text-xs font-semibold text-tinta-media">{heading}</dt>
      {side.cash > 0 && <dd className="dinheiro text-lg leading-tight">{formatMoney(side.cash)}</dd>}
      {side.propertyIds.map((id) => {
        const title = getTitle(id);
        return (
          <dd key={id} className="mt-0.5 flex items-center gap-1.5 leading-tight font-bold toque:mt-0 toque:min-h-11">
            {title.kind === 'LAND' ? (
              <span className="relative h-4 w-2.5 shrink-0 overflow-hidden rounded-xs" style={{ background: GROUP_COLORS[title.groupId] }}>
                <MotifFill groupId={title.groupId} />
              </span>
            ) : (
              <CompanyIcon id={id} className="size-3.5 shrink-0" />
            )}
            <span>
              <DeedLink propertyId={id} />
              {properties[id]!.mortgaged && <span className="block text-xs text-coral">Hipotecado</span>}
            </span>
          </dd>
        );
      })}
      {side.cardIds.map((id) => (
        <dd key={id} className="mt-0.5 leading-tight font-bold">
          Carta {getCard(id).name}
        </dd>
      ))}
    </div>
  );
}

/** As que esta pessoa enviou e ninguém respondeu ainda. */
export function SentOffers({ className = '' }: { className?: string }) {
  const { trades } = useGame();
  const myId = useMyId();
  const sent = trades.filter((trade) => trade.fromId === myId);
  if (sent.length === 0) return null;
  return (
    <ul className={`space-y-2 ${className}`} aria-label="Propostas enviadas">
      {sent.map((trade) => (
        <li key={trade.id}>
          <Outgoing trade={trade} />
        </li>
      ))}
    </ul>
  );
}

function Outgoing({ trade }: { trade: Trade }) {
  const game = useGame();
  const { locked, answer } = useAnswer();
  return (
    <article className="flex items-center gap-3 rounded-lg bg-mesa-alta p-3 text-sm leading-snug text-papel">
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
