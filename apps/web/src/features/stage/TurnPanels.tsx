import { getTitle, getTurnActions, hasManagementOptions } from '@rota/game-engine';
import { formatMoney } from '@rota/shared';
import { Dices, KeyRound } from 'lucide-react';
import { useAct } from '../../hooks/useAct';
import { useGame, useMe } from '../../hooks/useGame';
import { TitleDeed } from '../titles/TitleDeed';
import { PanelShell } from './PanelShell';

export function RollPanel() {
  const game = useGame();
  const { locked, send } = useAct();
  const isExtra = game.extraRoll;
  return (
    <div className="text-center">
      {isExtra && <p className="mb-2 font-bold text-ouro">Dupla! Você joga de novo.</p>}
      <button
        type="button"
        className="botao botao-ouro min-h-14 px-8 text-xl"
        disabled={locked}
        onClick={() => send({ type: 'ROLL' })}
      >
        <Dices className="size-6" aria-hidden="true" />
        Lançar dados
      </button>
    </div>
  );
}

export function JailPanel() {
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
          <button type="button" className="botao botao-ouro" disabled={locked} onClick={() => send({ type: 'ROLL' })}>
            <Dices className="size-5" aria-hidden="true" />
            Tentar uma dupla
          </button>
        )}
        <button
          type="button"
          className={`botao ${roll.allowed ? 'botao-papel' : 'botao-ouro'}`}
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
      </div>
    </PanelShell>
  );
}

export function PurchasePanel() {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const propertyId = game.pendingPurchase!;
  const { name, price } = getTitle(propertyId);
  const { buy } = getTurnActions(game, me.id);
  const canRaise = hasManagementOptions(game, me.id);
  return (
    <div className="sobre-papel grid w-full max-w-lg overflow-hidden rounded-xl border-2 border-tinta bg-papel text-tinta sm:grid-cols-[1.15fr_1fr]">
      <div className="hidden sm:block">
        <TitleDeed state={game} propertyId={propertyId} compact />
      </div>
      <div className="flex flex-col justify-center gap-3 border-papel-sombra p-4 sm:border-l-2">
        <div>
          <p className="text-lg leading-tight font-extrabold">{name} está à venda</p>
          <p className="dinheiro mt-1 text-2xl">{formatMoney(price)}</p>
          <p className="mt-1 text-sm leading-snug text-tinta-media">
            {buy.allowed
              ? `Comprando, você fica com ${formatMoney(me.cash - price)}.`
              : `Você tem ${formatMoney(me.cash)}.${canRaise ? ' Hipoteque ou venda algo em Meus títulos para chegar lá.' : ''}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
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
        </div>
      </div>
    </div>
  );
}

export function EndTurnPanel() {
  const { locked, send } = useAct();
  return (
    <div className="text-center">
      <button
        type="button"
        className="botao botao-ouro min-h-13 px-7 text-lg"
        disabled={locked}
        onClick={() => send({ type: 'END_TURN' })}
      >
        Encerrar turno
      </button>
      <p className="mt-3 text-sm text-white/85">Antes disso, você pode construir, hipotecar ou negociar.</p>
    </div>
  );
}
