import { activeOpponents, checkTradeTerms, getTitle, getTurnActions, tradeEstimate, tradeFees } from '@rota/game-engine';
import { formatMoney, type Money, type PlayerId, type PublicGameState, type TradeId, type TradeSide } from '@rota/shared';
import { Scale } from 'lucide-react';
import { useState } from 'react';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { GROUP_COLORS } from '../../components/art/palette';
import { getState, toast } from '../../services/store';
import { TopicHelp } from '../help/TopicHelp';
import { EstimateNote } from './EstimateNote';
import { GroupNotice } from './GroupNotice';
import { groupShortcuts, type Shortcut } from './shortcuts';
import { TradeSideEditor } from './TradeSideEditor';
import { EMPTY_SIDE, evenCash, hasMortgaged, referenceValue } from './tradeValue';

export interface TradeDraft {
  toId?: PlayerId;
  offer?: TradeSide;
  request?: TradeSide;
  /** Proposta que esta responde. Ela só é recusada quando a contraproposta for enviada. */
  replyTo?: TradeId;
}

/** Quem chega pelo título de alguém já encontra um preço justo por ele, para ajustar em vez de adivinhar. */
function firstOffer(game: PublicGameState, myId: PlayerId, { toId, request }: TradeDraft): TradeSide {
  if (!toId || !request) return EMPTY_SIDE;
  return { ...EMPTY_SIDE, cash: evenCash(game, { fromId: myId, toId, offer: EMPTY_SIDE, request })?.offer ?? 0 };
}

const list = (items: string[]): string => new Intl.ListFormat('pt-BR').format(items);

const evenText = ({ offer, request }: { offer: Money; request: Money }, name: string): string => {
  if (offer > 0) return `você paga ${formatMoney(offer)}`;
  return request > 0 ? `${name} paga ${formatMoney(request)}` : 'sem dinheiro';
};

export function TradeBuilder({ draft, onClose }: { draft: TradeDraft; onClose: () => void }) {
  const game = useGame();
  const myId = useMyId();
  const opponents = activeOpponents(game, myId);
  const [toId, setToId] = useState(draft.toId ?? opponents[0]?.id ?? '');
  const [offer, setOffer] = useState(() => draft.offer ?? firstOffer(game, myId, draft));
  const [request, setRequest] = useState(draft.request ?? EMPTY_SIDE);
  /** Os títulos hipotecados que a pessoa viu ao declarar ciência. */
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  /** Em tela estreita, um lado por vez. Quem chega querendo um título começa pelo que vai oferecer. */
  const [visibleSide, setVisibleSide] = useState<'offer' | 'request'>('offer');
  const { pending, run } = useAsync();
  // A ciência vale para o que a pessoa viu: mudou o que ela recebe hipotecado, por escolha dela ou por uma jogada do
  // dono, precisa confirmar de novo.
  const mortgaged = request.propertyIds.filter((id) => game.properties[id]!.mortgaged).sort().join();
  const aware = acknowledged === mortgaged;

  const recipient = game.players[toId];
  const { propose } = getTurnActions(game, myId);
  if (!recipient || !propose.allowed) {
    return (
      <Modal title="Negociar" onClose={onClose} width="26rem">
        <p className="px-5 pt-2 pb-6">{propose.reason ?? 'Não há com quem negociar agora.'}</p>
      </Modal>
    );
  }

  const untouched = [offer, request].every((side) => referenceValue(game, side) === 0 && side.cardIds.length === 0);
  const problem = checkTradeTerms(game, { fromId: myId, toId, offer, request });
  const fee = problem ? 0 : tradeFees(game, request);
  const needsAck = !problem && hasMortgaged(game, request);
  const terms = { fromId: myId, toId, offer, request };
  const even = tradeEstimate(game, terms).favors === null ? null : evenCash(game, terms);
  const given = referenceValue(game, offer);
  const received = referenceValue(game, request);

  const shortcuts = draft.replyTo ? [] : groupShortcuts(game, myId);
  const start = ({ toId, propertyIds }: Shortcut): void => {
    const wanted = { ...EMPTY_SIDE, propertyIds };
    setToId(toId);
    setRequest(wanted);
    setOffer(firstOffer(game, myId, { toId, request: wanted }));
    setVisibleSide('offer');
  };

  const submit = (): void =>
    run(async () => {
      const sent = await act({ type: 'PROPOSE_TRADE', toId, offer, request, acknowledgeMortgages: aware });
      if (!sent) return;
      const { replyTo } = draft;
      const isStillOpen = getState().game?.trades.some((item) => item.id === replyTo);
      if (replyTo && isStillOpen) await act({ type: 'DECLINE_TRADE', tradeId: replyTo });
      toast(`${replyTo ? 'Contraproposta' : 'Proposta'} enviada a ${recipient.name}.`, 'success');
      onClose();
    });

  return (
    <Modal
      title={draft.replyTo ? 'Contraproposta' : 'Negociar'}
      onClose={onClose}
      width="46rem"
      help={<TopicHelp topic="negociacao" />}
      // Um toque fora da janela não pode jogar fora uma proposta pela metade.
      keepOpen={!untouched}
    >
      <div className="px-5 pt-3 pb-4">
        {draft.replyTo && (
          <p className="mb-4 text-sm leading-snug text-tinta-media">
            Ajuste os termos e envie. A proposta original só é recusada quando você enviar esta.
          </p>
        )}
        {opponents.length > 1 && !draft.replyTo && (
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
                className={`flex items-center gap-2 rounded-lg border-2 py-1 pr-3 pl-1.5 font-bold toque:min-h-12 ${
                  player.id === toId ? 'border-tinta bg-ouro' : 'border-papel-sombra hover:border-tinta'
                }`}
              >
                <PawnIcon pawn={player.pawn} color={player.color} className="size-8" />
                {player.name}
              </button>
            ))}
          </div>
        )}
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-papel-sombra p-1 sm:hidden" role="group" aria-label="Lado da proposta">
          {(
            [
              ['offer', 'Você entrega', given],
              ['request', `${recipient.name} entrega`, received],
            ] as const
          ).map(([side, label, value]) => (
            <button
              key={side}
              type="button"
              aria-pressed={visibleSide === side}
              onClick={() => setVisibleSide(side)}
              className={`min-h-13 min-w-0 rounded-lg px-2 leading-tight ${visibleSide === side ? 'bg-papel shadow-sm' : ''}`}
            >
              <span className="block truncate text-sm font-bold">{label}</span>
              <span className="dinheiro block text-tinta-media">{formatMoney(value)}</span>
            </button>
          ))}
        </div>
        {/* A altura mínima evita que a janela encolha sob o dedo ao trocar de lado. */}
        <div className="grid min-h-[48dvh] content-start gap-6 sm:min-h-0 sm:grid-cols-2">
          <div className={visibleSide === 'offer' ? '' : 'hidden sm:block'}>
            <TradeSideEditor game={game} ownerId={myId} heading="Você entrega" side={offer} onChange={setOffer} />
          </div>
          <div className={visibleSide === 'request' ? '' : 'hidden sm:block'}>
            <TradeSideEditor
              game={game}
              ownerId={toId}
              heading={`${recipient.name} entrega`}
              side={request}
              onChange={setRequest}
            />
          </div>
        </div>
      </div>
      <div className="sticky bottom-0 teclado:static border-t-2 border-tinta bg-papel px-5 pt-3 pb-4 text-sm leading-snug sm:flex sm:items-center sm:justify-between sm:gap-5">
        <div className="min-w-0">
          {untouched && shortcuts.length === 0 && (
            <p>Marque o que cada lado entrega. Dinheiro sozinho não vale: inclua um título ou uma carta.</p>
          )}
          {untouched && shortcuts.length > 0 && (
            <div role="group" aria-label="Trocas que fecham um grupo seu">
              <p>Comece por uma troca que fecha um grupo seu:</p>
              {/* No celular, em uma fileira que desliza: empilhados, tomariam o lugar da lista de títulos. */}
              <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                {shortcuts.map((shortcut) => (
                  <button key={shortcut.groupId} type="button" className="botao botao-papel botao-compacto shrink-0" onClick={() => start(shortcut)}>
                    <span className="relative size-4 shrink-0 overflow-hidden rounded-sm" style={{ background: GROUP_COLORS[shortcut.groupId] }}>
                      <MotifFill groupId={shortcut.groupId} />
                    </span>
                    {list(shortcut.propertyIds.map((id) => getTitle(id).name))}, de {game.players[shortcut.toId]!.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!untouched && <EstimateNote game={game} terms={terms} myId={myId} />}
          {!untouched && <GroupNotice game={game} terms={terms} myId={myId} />}
          {even && (
            <button
              type="button"
              className="botao botao-papel botao-compacto mt-2"
              onClick={() => {
                setOffer({ ...offer, cash: even.offer });
                setRequest({ ...request, cash: even.request });
              }}
            >
              <Scale className="size-4" aria-hidden="true" />
              Equilibrar: {evenText(even, recipient.name)}
            </button>
          )}
          {needsAck && (
            <label className="mt-2 flex items-start gap-2.5 font-semibold toque:min-h-11">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-cobalto toque:size-5"
                checked={aware}
                onChange={(event) => setAcknowledged(event.target.checked ? mortgaged : null)}
              />
              <span>
                Sei que vou receber título hipotecado: pago {formatMoney(fee)} de taxa de cartório agora e só cobro aluguel
                depois de resgatar.
              </span>
            </label>
          )}
          {problem && !untouched && <p className="mt-1.5 font-semibold text-coral">{problem.message}</p>}
        </div>
        <div className="mt-3 flex shrink-0 justify-end gap-3 sm:mt-0">
          <button type="button" className="botao botao-papel" onClick={onClose}>
            Voltar
          </button>
          <button
            type="button"
            className="botao botao-ouro flex-1 sm:flex-none"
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
