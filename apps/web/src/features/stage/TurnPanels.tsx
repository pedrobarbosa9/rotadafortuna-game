import { getTitle, getTurnActions, hasManagementOptions } from '@rota/game-engine';
import { formatMoney } from '@rota/shared';
import { Dices, Handshake, House, KeyRound, ScrollText } from 'lucide-react';
import { useMemo } from 'react';
import { useAct } from '../../hooks/useAct';
import { useGame, useMe } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { HintCard } from '../help/HintCard';
import { TopicHelp } from '../help/TopicHelp';
import { GroupStatus } from '../titles/GroupStatus';
import { DeedLink } from '../titles/DeedLink';
import { TitleDeed } from '../titles/TitleDeed';
import type { TradeDraft } from '../trade/TradeBuilder';
import { EMPTY_SIDE } from '../trade/tradeValue';
import { buildAdvice } from './buildAdvice';
import { PanelShell } from './PanelShell';
import { riskText } from './riskText';

interface PanelProps {
  onManage?: () => void;
}

/** Atalho para levantar dinheiro, ao lado da decisão que depende dele. Fora disso, os títulos já têm lugar na tela. */
function ManageButton({ onManage }: { onManage: () => void }) {
  return (
    <button type="button" className="botao botao-mesa" onClick={onManage}>
      <ScrollText className="size-5" aria-hidden="true" />
      Administrar
    </button>
  );
}

export function RollPanel({ onBuild }: { onBuild: () => void }) {
  const game = useGame();
  const me = useMe()!;
  const { canBuild } = useMemo(() => buildAdvice(game, me.id), [game, me.id]);
  const { locked, send } = useAct();
  const isExtra = game.extraRoll;
  // Os dados desta jogada já estão rolando: a frase falava dos anteriores, e ao lado de um 2 e um 4 pareceria erro.
  const isRolling = useClient((state) => state.scene.busy);
  return (
    <div className="flex w-full max-w-md flex-col items-center text-center mesa:w-auto">
      {isExtra && <p className={`mb-2 font-bold text-ouro ${isRolling ? 'invisible' : ''}`}>Dupla! Você joga de novo.</p>}
      <button
        type="button"
        className="botao botao-ouro min-h-15 w-full px-8 text-xl mesa:min-h-14 mesa:w-auto"
        data-acao="ROLL"
        disabled={locked}
        onClick={() => send({ type: 'ROLL' })}
      >
        <Dices className="size-6" aria-hidden="true" />
        Lançar dados
      </button>
      <RollRisk isRolling={isRolling} />
      {canBuild && (
        // Antes de lançar também é hora: quem vem atrás já paga pela casa nova.
        <button type="button" className={`botao botao-mesa mt-3 ${isRolling ? 'invisible' : ''}`} data-acao="BUILD" disabled={locked} onClick={onBuild}>
          <House className="size-5" aria-hidden="true" />
          Construir
        </button>
      )}
    </div>
  );
}

/** O que o lançamento pode custar, a tempo de decidir se vale construir agora ou guardar dinheiro. */
function RollRisk({ isRolling }: { isRolling: boolean }) {
  const game = useGame();
  const me = useMe()!;
  const text = useMemo(() => riskText(game, me.id), [game, me.id]);
  if (!text) return null;
  return (
    <p className={`mx-auto mt-2 max-w-xs text-sm leading-snug text-balance text-white/95 ${isRolling ? 'invisible' : ''}`}>
      {/* Uma frase por linha: corridas, a segunda começava no fim da primeira. */}
      {text.split(/(?<=\.) /).map((sentence) => (
        <span key={sentence} className="block">
          {sentence}{' '}
        </span>
      ))}
    </p>
  );
}

export function JailPanel({ onManage }: PanelProps) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const { roll, payBail, useJailPass } = getTurnActions(game, me.id);
  const { bail, maxJailAttempts } = game.ruleset.economy;
  return (
    <PanelShell title="Você está na detenção" help="detencao">
      <p className="leading-snug text-tinta-media">
        {roll.allowed
          ? `Tentativa ${me.jailAttempts + 1} de ${maxJailAttempts}. Uma dupla liberta e já move o seu peão.`
          : roll.reason}
        {!roll.allowed &&
          me.cash < bail &&
          ` Faltam ${formatMoney(bail - me.cash)}: ao continuar, a fiança vira uma dívida e você poderá hipotecar, vender ou negociar para quitá-la.`}
        {roll.allowed && !payBail.allowed && ` ${payBail.reason}`}
      </p>
      <div className="mt-3 flex flex-wrap justify-center gap-2.5">
        {roll.allowed && (
          <button type="button" className="botao botao-ouro px-3.5" disabled={locked} onClick={() => send({ type: 'ROLL' })}>
            <Dices className="hidden size-5 sm:block" aria-hidden="true" />
            Tentar uma dupla
          </button>
        )}
        <button
          type="button"
          className={`botao px-3.5 ${roll.allowed ? 'botao-papel' : 'botao-ouro'}`}
          data-acao="PAY_BAIL"
          disabled={locked || !payBail.allowed}
          onClick={() => send({ type: 'PAY_BAIL' })}
        >
          Pagar {formatMoney(bail)}
        </button>
        {useJailPass.allowed && (
          <button
            type="button"
            className="botao botao-esmeralda"
            disabled={locked}
            onClick={() => send({ type: 'USE_JAIL_PASS' })}
          >
            <KeyRound className="size-5" aria-hidden="true" />
            Usar carta
          </button>
        )}
        {/* Sem dinheiro para a fiança, o caminho é levantar recursos. */}
        {onManage && !payBail.allowed && <ManageButton onManage={onManage} />}
      </div>
      <HintCard id="detencao" />
    </PanelShell>
  );
}

export function PurchasePanel({ onManage }: PanelProps) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const propertyId = game.pendingPurchase!;
  const { price } = getTitle(propertyId);
  const { buy } = getTurnActions(game, me.id);
  const canRaise = hasManagementOptions(game, me.id);
  return (
    <div className="sobre-papel grid max-h-full w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-xl border-2 border-tinta bg-papel text-tinta amplo:grid-cols-[1.15fr_1fr] @max-[36rem]/tabuleiro:grid-cols-1!">
      {/* Em uma janela estreita, a tabela empurraria os botões para fora: o nome do título a abre. */}
      <div className="hidden amplo:block @max-[36rem]/tabuleiro:hidden!">
        <TitleDeed state={game} propertyId={propertyId} compact />
      </div>
      {/* No alto, e não no meio: em janela baixa, o que ficasse no meio de uma coluna comprida sairia da vista. */}
      <div className="flex flex-col gap-3 border-papel-sombra p-3.5 amplo:row-span-2 amplo:border-l-2 amplo:p-4 @max-[36rem]/tabuleiro:border-l-0!">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 amplo:block">
            <div className="flex items-center justify-between gap-2">
              <p className="text-lg leading-tight font-extrabold">
                <DeedLink propertyId={propertyId} /> está à venda
              </p>
              <TopicHelp topic="compra" className="toque:-my-2" />
            </div>
            <p className="dinheiro text-2xl amplo:mt-1">{formatMoney(price)}</p>
          </div>
          <p className="mt-1 text-sm leading-snug text-tinta-media">
            {buy.allowed
              ? `Comprando, você fica com ${formatMoney(me.cash - price)}.`
              : `Você tem ${formatMoney(me.cash)}.${canRaise ? ' Hipoteque ou venda algo em Meus títulos para chegar lá.' : ''}`}
          </p>
          <div className="mt-2">
            <GroupStatus propertyId={propertyId} />
          </div>
        </div>
        {/* Ao lado da escritura a coluna é estreita: lado a lado, "Mandar a leilão" quebrava em duas linhas. */}
        <div className="flex flex-wrap gap-3 amplo:flex-col">
          <button
            type="button"
            className="botao botao-ouro flex-1 amplo:flex-none"
            data-acao="BUY"
            disabled={locked || !buy.allowed}
            onClick={() => send({ type: 'BUY' })}
          >
            Comprar
          </button>
          <button
            type="button"
            className="botao botao-papel flex-1 amplo:flex-none"
            disabled={locked}
            onClick={() => send({ type: 'DECLINE_PURCHASE' })}
          >
            {game.ruleset.auctionOnDecline ? 'Mandar a leilão' : 'Recusar'}
          </button>
          {onManage && !buy.allowed && <ManageButton onManage={onManage} />}
        </div>
      </div>
      {/* Embaixo da tabela sobra lugar; debaixo dos botões, em um notebook, a dica saía cortada. Em um tabuleiro pequeno ela não cabe. */}
      <div className="@max-[45rem]/tabuleiro:hidden px-3.5 pb-3.5 empty:hidden amplo:col-start-1 amplo:row-start-2 amplo:-mt-4 amplo:px-3 amplo:pb-2">
        <HintCard id="compra" />
      </div>
    </div>
  );
}

interface EndTurnProps {
  onTrade: (draft?: TradeDraft) => void;
  onBuild: () => void;
}

/** Encerrar e, antes disso, o que mais pesa na partida: o que falta para construir e o negócio que resolveria. */
export function EndTurnPanel({ onTrade, onBuild }: EndTurnProps) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const { text, canBuild, deal } = useMemo(() => buildAdvice(game, me.id), [game, me.id]);
  const { propose } = getTurnActions(game, me.id);
  // Na lição só vale o passo do roteiro: a proposta nunca sairia.
  const isLocal = useClient((state) => state.local !== null);
  const offer = (): void =>
    onTrade(deal && { toId: deal.toId, request: { ...EMPTY_SIDE, propertyIds: deal.propertyIds } });
  return (
    <div className="w-full max-w-md text-center">
      <div className="flex flex-wrap justify-center gap-2 mesa:gap-3">
        {canBuild && (
          // Direto na lista do que dá para construir: a regra pede casas por igual, um terreno de cada vez.
          <button type="button" className="botao botao-esmeralda px-3 mesa:px-4.5" data-acao="BUILD" disabled={locked} onClick={onBuild}>
            <House className="size-5" aria-hidden="true" />
            Construir
          </button>
        )}
        {propose.allowed && !isLocal && (
          <button type="button" className="botao botao-papel px-3 mesa:px-4.5" disabled={locked} onClick={offer}>
            <Handshake className="size-5" aria-hidden="true" />
            {deal ? 'Propor troca' : 'Fazer proposta'}
          </button>
        )}
        <button
          type="button"
          className="botao botao-ouro min-h-13 flex-[1_0_100%] px-7 text-lg mesa:flex-none"
          data-acao="END_TURN"
          disabled={locked}
          onClick={() => send({ type: 'END_TURN' })}
        >
          Encerrar turno
        </button>
      </div>
      <p className="mx-auto mt-2.5 max-w-sm text-sm leading-snug text-balance text-white" data-conselho>
        {text}
      </p>
    </div>
  );
}
