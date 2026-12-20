import { getTitle, getTurnActions, hasManagementOptions } from '@rota/game-engine';
import { formatMoney } from '@rota/shared';
import { Dices, KeyRound, ScrollText } from 'lucide-react';
import { useAct } from '../../hooks/useAct';
import { useGame, useMe } from '../../hooks/useGame';
import { TitleDeed } from '../titles/TitleDeed';
import { PanelShell } from './PanelShell';

interface PanelProps {
  onManage?: () => void;
}

/** Atalho para construir, vender, hipotecar e resgatar, ao lado da decisão do turno. */
function ManageButton({ onManage }: { onManage: () => void }) {
  return (
    <button type="button" className="botao botao-mesa" onClick={onManage}>
      <ScrollText className="size-5" aria-hidden="true" />
      Administrar
    </button>
  );
}

export function RollPanel({ onManage }: PanelProps) {
  const game = useGame();
  const { locked, send } = useAct();
  const isExtra = game.extraRoll;
  return (
    <div className="w-full max-w-md text-center mesa:w-auto">
      {isExtra && <p className="mb-2 font-bold text-ouro">Dupla! Você joga de novo.</p>}
      <button
        type="button"
        className="botao botao-ouro min-h-15 w-full px-8 text-xl mesa:min-h-14 mesa:w-auto"
        disabled={locked}
        onClick={() => send({ type: 'ROLL' })}
      >
        <Dices className="size-6" aria-hidden="true" />
        Lançar dados
      </button>
      {onManage && (
        <div className="mt-3">
          <ManageButton onManage={onManage} />
        </div>
      )}
    </div>
  );
}

export function JailPanel({ onManage }: PanelProps) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const { roll, payBail, useJailPass } = getTurnActions(game, me.id);
  const { bail, maxJailAttempts } = game.ruleset.economy;
  return (
    <PanelShell title="Você está na detenção">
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
    </PanelShell>
  );
}

export function PurchasePanel({ onManage }: PanelProps) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const propertyId = game.pendingPurchase!;
  const { name, price } = getTitle(propertyId);
  const { buy } = getTurnActions(game, me.id);
  const canRaise = hasManagementOptions(game, me.id);
  return (
    <div className="sobre-papel grid w-full max-w-lg overflow-hidden rounded-xl border-2 border-tinta bg-papel text-tinta amplo:grid-cols-[1.15fr_1fr]">
      <div className="hidden amplo:block">
        <TitleDeed state={game} propertyId={propertyId} compact />
      </div>
      <div className="flex flex-col justify-center gap-3 border-papel-sombra p-3.5 amplo:border-l-2 amplo:p-4">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 amplo:block">
            <p className="text-lg leading-tight font-extrabold">{name} está à venda</p>
            <p className="dinheiro text-2xl amplo:mt-1">{formatMoney(price)}</p>
          </div>
          <p className="mt-1 text-sm leading-snug text-tinta-media">
            {buy.allowed
              ? `Comprando, você fica com ${formatMoney(me.cash - price)}.`
              : `Você tem ${formatMoney(me.cash)}.${canRaise ? ' Hipoteque ou venda algo em Meus títulos para chegar lá.' : ''}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="botao botao-ouro flex-1"
            disabled={locked || !buy.allowed}
            onClick={() => send({ type: 'BUY' })}
          >
            Comprar
          </button>
          <button
            type="button"
            className="botao botao-papel flex-1"
            disabled={locked}
            onClick={() => send({ type: 'DECLINE_PURCHASE' })}
          >
            {game.ruleset.auctionOnDecline ? 'Mandar a leilão' : 'Recusar'}
          </button>
          {onManage && !buy.allowed && <ManageButton onManage={onManage} />}
        </div>
      </div>
    </div>
  );
}

export function EndTurnPanel({ onManage }: PanelProps) {
  const { locked, send } = useAct();
  return (
    <div className="w-full max-w-md text-center mesa:w-auto">
      <div className="flex flex-wrap justify-center gap-3">
        {onManage && <ManageButton onManage={onManage} />}
        <button
          type="button"
          className="botao botao-ouro min-h-13 flex-1 px-7 text-lg mesa:flex-none"
          disabled={locked}
          onClick={() => send({ type: 'END_TURN' })}
        >
          Encerrar turno
        </button>
      </div>
      <p className="mt-3 text-sm text-white/85">Antes disso, você pode construir, hipotecar ou negociar.</p>
    </div>
  );
}
