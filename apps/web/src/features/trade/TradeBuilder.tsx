import { activeOpponents, checkTradeTerms, getTitle, getTurnActions, tradeFees } from '@rota/game-engine';
import { formatMoney, type PlayerId, type PublicGameState, type Trade, type TradeId, type TradeSide } from '@rota/shared';
import { RotateCcw, Tag } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { GROUP_COLORS } from '../../components/art/palette';
import { getState, toast, useClient } from '../../services/store';
import { TopicHelp } from '../help/TopicHelp';
import { listSide } from '../history/describeEvent';
import { GroupNotice } from './GroupNotice';
import { asksTheSame, isSameOffer, lastRefusal } from './refusal';
import { groupShortcuts, type Shortcut } from './shortcuts';
import { SentOffers } from './TradeOffers';
import { TradeSideEditor } from './TradeSideEditor';
import { EMPTY_SIDE, hasMortgaged, isEmptySide, listPrice } from './tradeValue';

export interface TradeDraft {
  toId?: PlayerId;
  offer?: TradeSide;
  request?: TradeSide;
  /** Proposta que esta responde. Ela só é recusada quando a contraproposta for enviada. */
  replyTo?: TradeId;
}

/** Quem chega pelo título de alguém parte do preço da escritura, para ajustar em vez de digitar do zero. */
function firstOffer(game: PublicGameState, myId: PlayerId, request: TradeSide = EMPTY_SIDE): TradeSide {
  const price = listPrice(request);
  return { ...EMPTY_SIDE, cash: price <= game.players[myId]!.cash ? price : 0 };
}

const list = (items: string[]): string => new Intl.ListFormat('pt-BR').format(items);

export function TradeBuilder({ draft, onClose }: { draft: TradeDraft; onClose: () => void }) {
  const game = useGame();
  const myId = useMyId();
  const opponents = activeOpponents(game, myId);
  const signsOf = (id: PlayerId): number => game.forSale.filter((title) => game.properties[title]!.ownerId === id).length;
  // Aberta do zero, começa por quem pendurou uma placa: é quem disse que ouve propostas.
  const seller = draft.toId ? undefined : opponents.find(({ id }) => signsOf(id) > 0);
  const history = useClient((state) => state.history);
  const refusal = useMemo(() => lastRefusal(history, game, myId), [history, game, myId]);
  // Pedir de novo o que acabou de ser recusado parte do que já se ofereceu, e não do preço da escritura.
  const resumed = !draft.offer && refusal && asksTheSame(refusal, draft.toId, draft.request) ? refusal : null;
  const [toId, setToId] = useState(draft.toId ?? seller?.id ?? opponents[0]?.id ?? '');
  const [offer, setOffer] = useState(() => resumed?.offer ?? draft.offer ?? firstOffer(game, myId, draft.request));
  const [request, setRequest] = useState(resumed?.request ?? draft.request ?? EMPTY_SIDE);
  /** Os títulos hipotecados que a pessoa viu ao declarar ciência. */
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  /** Em tela estreita, um lado por vez. Quem chega querendo um título começa pelo que vai oferecer; por uma placa, pelo que está à venda. */
  const [visibleSide, setVisibleSide] = useState<'offer' | 'request'>(seller ? 'request' : 'offer');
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
        <div className="px-5 pt-2 pb-6">
          <p>{propose.reason ?? 'Não há com quem negociar agora.'}</p>
          <SentOffers className="mt-4" />
        </div>
      </Modal>
    );
  }

  const untouched = isEmptySide(offer) && isEmptySide(request);
  const problem = checkTradeTerms(game, { fromId: myId, toId, offer, request });
  const fee = problem ? 0 : tradeFees(game, request);
  const needsAck = !problem && hasMortgaged(game, request);
  const terms = { fromId: myId, toId, offer, request };

  // O que acabou de ser recusado, ou ainda espera resposta, não é sugestão.
  const asked = [...game.trades.filter(({ fromId }) => fromId === myId), ...(refusal ? [refusal] : [])];
  const isRepeated = ({ toId, propertyIds }: Shortcut): boolean => asked.some((trade) => asksTheSame(trade, toId, { ...EMPTY_SIDE, propertyIds }));
  const shortcuts = draft.replyTo ? [] : groupShortcuts(game, myId).filter((shortcut) => !isRepeated(shortcut));
  const isRefused = !draft.replyTo && refusal !== null && isSameOffer(refusal, terms);
  const start = ({ toId, propertyIds }: Shortcut): void => {
    const wanted = { ...EMPTY_SIDE, propertyIds };
    setToId(toId);
    setRequest(wanted);
    setOffer(firstOffer(game, myId, wanted));
    setVisibleSide('offer');
  };

  const resume = (trade: Trade): void => {
    setToId(trade.toId);
    setRequest(trade.request);
    setOffer(trade.offer);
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
        {/* No computador elas já estão à vista, ao lado do tabuleiro. */}
        {!draft.replyTo && <SentOffers className="mb-4 mesa:hidden" />}
        {draft.replyTo && (
          <p className="mb-4 text-sm leading-snug text-tinta-media">
            Ajuste os termos e envie. A proposta original só é recusada quando você enviar esta.
          </p>
        )}
        {isRefused && (
          <p className="mb-4 text-sm leading-snug text-tinta-media">{recipient.name} recusou esta oferta. Melhore algum dos lados e envie de novo.</p>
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
                {signsOf(player.id) > 0 && (
                  <span className="flex items-center gap-1 rounded-sm border border-tinta bg-papel px-1 text-xs">
                    <Tag className="size-3" aria-hidden="true" />
                    {signsOf(player.id)}
                    <span className="sr-only"> à venda</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-papel-sombra p-1 sm:hidden" role="group" aria-label="Lado da proposta">
          {(
            [
              ['offer', 'Você entrega', offer],
              ['request', `${recipient.name} entrega`, request],
            ] as const
          ).map(([side, label, content]) => (
            <button
              key={side}
              type="button"
              aria-pressed={visibleSide === side}
              onClick={() => setVisibleSide(side)}
              className={`min-h-13 min-w-0 rounded-lg px-2 leading-tight ${visibleSide === side ? 'bg-papel shadow-sm' : ''}`}
            >
              <span className="block truncate text-sm font-bold">{label}</span>
              {/* Com um lado escondido, o resumo dele. O que é, e não quanto vale. */}
              <span className="block truncate text-sm text-tinta-media">{listSide(content) || 'Nada ainda'}</span>
            </button>
          ))}
        </div>
        {/* A altura mínima evita que a janela encolha sob o dedo ao trocar de lado. */}
        <div className="grid min-h-[48dvh] content-start gap-6 sm:min-h-0 sm:grid-cols-2">
          <div className={visibleSide === 'offer' ? '' : 'hidden sm:block'}>
            <TradeSideEditor
              game={game}
              ownerId={myId}
              receiver={{ id: toId, name: recipient.name, isMe: false, gives: request.propertyIds }}
              heading="Você entrega"
              side={offer}
              onChange={setOffer}
            />
          </div>
          <div className={visibleSide === 'request' ? '' : 'hidden sm:block'}>
            <TradeSideEditor
              game={game}
              ownerId={toId}
              receiver={{ id: myId, name: game.players[myId]!.name, isMe: true, gives: offer.propertyIds }}
              heading={`${recipient.name} entrega`}
              side={request}
              onChange={setRequest}
            />
          </div>
        </div>
      </div>
      <div className="sticky bottom-0 teclado:static border-t-2 border-tinta bg-papel px-5 pt-3 pb-4 text-sm leading-snug sm:flex sm:items-center sm:justify-between sm:gap-5">
        <div className="min-w-0">
          {untouched && shortcuts.length === 0 && !refusal && (
            <p>Marque o que cada lado entrega. Dinheiro sozinho não vale: inclua um título ou uma carta.</p>
          )}
          {untouched && (shortcuts.length > 0 || refusal) && (
            <div role="group" aria-label={refusal ? 'Por onde começar' : 'Trocas que fecham um grupo seu'}>
              <p>{refusal ? 'Por onde começar:' : 'Comece por uma troca que fecha um grupo seu:'}</p>
              {/* No celular, em uma fileira que desliza: empilhados, tomariam o lugar da lista de títulos. */}
              <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                {refusal && (
                  <button type="button" className="botao botao-papel botao-compacto shrink-0" onClick={() => resume(refusal)}>
                    <RotateCcw className="size-4" aria-hidden="true" />
                    Melhorar a oferta que {game.players[refusal.toId]!.name} recusou
                  </button>
                )}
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
          {!untouched && <GroupNotice game={game} terms={terms} myId={myId} />}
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
