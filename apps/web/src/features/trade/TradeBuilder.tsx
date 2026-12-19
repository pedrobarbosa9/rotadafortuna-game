import { activeOpponents, checkTradeTerms, getTurnActions, tradeFees } from '@rota/game-engine';
import { formatMoney, type PlayerId, type TradeSide } from '@rota/shared';
import { useState } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { toast } from '../../services/store';
import { TradeSideEditor } from './TradeSideEditor';
import { EMPTY_SIDE, hasMortgaged, referenceValue } from './tradeValue';

export interface TradeDraft {
  toId?: PlayerId;
  offer?: TradeSide;
  request?: TradeSide;
}

export function TradeBuilder({ draft, onClose }: { draft: TradeDraft; onClose: () => void }) {
  const game = useGame();
  const myId = useMyId();
  const opponents = activeOpponents(game, myId);
  const [toId, setToId] = useState(draft.toId ?? opponents[0]?.id ?? '');
  const [offer, setOffer] = useState(draft.offer ?? EMPTY_SIDE);
  const [request, setRequest] = useState(draft.request ?? EMPTY_SIDE);
  const [aware, setAware] = useState(false);
  const { pending, run } = useAsync();

  const recipient = game.players[toId];
  const trade = getTurnActions(game, myId).trade;
  if (!recipient || !trade.allowed) {
    return (
      <Modal title="Negociar" onClose={onClose} width="26rem">
        <p className="px-5 pt-2 pb-6">{trade.reason ?? 'Não há com quem negociar agora.'}</p>
      </Modal>
    );
  }

  const untouched = [offer, request].every((side) => referenceValue(game, side) === 0 && side.cardIds.length === 0);
  const problem = checkTradeTerms(game, { fromId: myId, toId, offer, request });
  const fee = problem ? 0 : tradeFees(game, request);
  const needsAck = !problem && hasMortgaged(game, request);
  const given = referenceValue(game, offer);
  const received = referenceValue(game, request);

  const submit = (): void =>
    run(async () => {
      const sent = await act({ type: 'PROPOSE_TRADE', toId, offer, request, acknowledgeMortgages: aware });
      if (!sent) return;
      toast(`Proposta enviada a ${recipient.name}.`, 'success');
      onClose();
    });

  return (
    <Modal title="Negociar" onClose={onClose} width="46rem">
      <div className="px-5 pt-3 pb-5">
        {opponents.length > 1 && (
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Com quem negociar">
            {opponents.map((player) => (
              <button
                key={player.id}
                type="button"
                aria-pressed={player.id === toId}
                onClick={() => {
                  setToId(player.id);
                  setRequest(EMPTY_SIDE);
                }}
                className={`flex items-center gap-2 rounded-lg border-2 py-1 pr-3 pl-1.5 font-bold ${
                  player.id === toId ? 'border-tinta bg-ouro' : 'border-papel-sombra hover:border-tinta'
                }`}
              >
                <PawnIcon pawn={player.pawn} color={player.color} className="size-8" />
                {player.name}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-6 sm:grid-cols-2">
          <TradeSideEditor game={game} ownerId={myId} heading="Você entrega" side={offer} onChange={setOffer} />
          <TradeSideEditor
            game={game}
            ownerId={toId}
            heading={`${recipient.name} entrega`}
            side={request}
            onChange={setRequest}
          />
        </div>
        <div className="mt-4 border-t-2 border-tinta pt-3 text-sm leading-snug">
          {untouched ? (
            <p>Marque o que cada lado entrega. Dinheiro sozinho não vale: inclua um título ou uma carta.</p>
          ) : (
          <p>
            Pelo preço de tabela, você entrega <strong className="dinheiro">{formatMoney(given)}</strong> e recebe{' '}
            <strong className="dinheiro">{formatMoney(received)}</strong>. Diferença de{' '}
            <strong className="dinheiro">{formatMoney(Math.abs(received - given))}</strong>
            {received === given ? '.' : received > given ? ' a seu favor.' : ` a favor de ${recipient.name}.`}
          </p>
          )}
          {needsAck && (
            <label className="mt-3 flex items-start gap-2.5 font-semibold">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-cobalto"
                checked={aware}
                onChange={(event) => setAware(event.target.checked)}
              />
              <span>
                Sei que vou receber título hipotecado: pago {formatMoney(fee)} de taxa de cartório agora e só cobro
                aluguel depois de resgatar.
              </span>
            </label>
          )}
          {problem && !untouched && <p className="mt-2 font-semibold text-coral">{problem.message}</p>}
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-3">
          <button type="button" className="botao botao-papel" onClick={onClose}>
            Voltar
          </button>
          <button
            type="button"
            className="botao botao-ouro"
            disabled={pending || problem !== null || (needsAck && !aware)}
            onClick={submit}
          >
            Enviar proposta
          </button>
        </div>
      </div>
    </Modal>
  );
}
