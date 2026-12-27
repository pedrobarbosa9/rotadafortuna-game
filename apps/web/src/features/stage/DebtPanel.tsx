import { getTitle, getTurnActions, previewRaise, unpayableAmount } from '@rota/game-engine';
import { formatMoney } from '@rota/shared';
import { useMemo, useState } from 'react';
import { ConfirmTap } from '../../components/ConfirmTap';
import { ConfirmModal } from '../../components/Modal';
import { useAct } from '../../hooks/useAct';
import { useGame, useMe } from '../../hooks/useGame';
import { summarize } from '../history/streakText';
import { rentReason } from '../titles/rentReason';
import { HintCard } from '../help/HintCard';
import { PanelShell } from './PanelShell';
import { fundingOptions } from './fundingOptions';

export function DebtPanel({ onTrade }: { onTrade: () => void }) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const [confirming, setConfirming] = useState<'raise' | 'bankruptcy' | null>(null);
  const debt = game.debts[0]!;
  const creditor = debt.creditorId === 'BANK' ? 'o banco' : game.players[debt.creditorId]!.name;
  const { payDebt, raiseAndPay, declareBankruptcy } = getTurnActions(game, me.id);
  const missing = Math.max(0, debt.amount - me.cash);
  const options = fundingOptions(game, me.id);
  const reason = debt.propertyId && rentReason(game.ruleset.economy, debt);
  // O que a mesa venderia por ela, pelos mesmos passos que o servidor vai dar.
  const plan = useMemo(() => summarize(previewRaise(game, me.id), game.ruleset.economy, 'present'), [game, me.id]);
  // Só nomes completam a frase; com "Hipotecas: …" na frente, são outra.
  const places = plan?.places && (plan.places.includes(':') ? `. ${plan.places}` : `: ${plan.places}`);
  const isAutomatic = missing > 0 && raiseAndPay.allowed && plan !== null;

  return (
    <PanelShell title={`Você deve ${formatMoney(debt.amount)}`} help="divida">
      <p className="leading-snug text-tinta-media">
        O pagamento é para {creditor}
        {debt.propertyId ? `, pelo aluguel de ${getTitle(debt.propertyId).name}${reason ? `, ${reason}` : ''}` : ''}.{' '}
        {missing > 0 ? (
          <strong className="text-coral">Faltam {formatMoney(missing)}.</strong>
        ) : (
          <strong className="text-esmeralda">O saldo já cobre a dívida.</strong>
        )}
      </p>
      {missing > 0 && options.length > 0 && (
        <ul className="rolagem mt-3 max-h-36 deitado:mt-2 deitado:max-h-24 divide-y divide-papel-sombra overflow-y-auto border-y-2 border-tinta">
          {options.map(({ key, label, amount, action }) => (
            <li key={key}>
              <ConfirmTap
                disabled={locked}
                onConfirm={() => send(action)}
                className="min-h-10 w-full rounded-sm px-2 text-left text-sm font-semibold hover:bg-papel-sombra disabled:text-tinta-media toque:min-h-12"
              >
                <span className="flex w-full items-center justify-between gap-3">
                  <span>{label}</span>
                  <span className="dinheiro text-esmeralda">+ {formatMoney(amount)}</span>
                </span>
              </ConfirmTap>
            </li>
          ))}
        </ul>
      )}
      {declareBankruptcy.allowed && (
        <p className="mt-3 text-sm leading-snug">
          Mesmo vendendo tudo, faltariam {formatMoney(unpayableAmount(game, me.id))}. Só uma negociação evita a
          falência.
        </p>
      )}
      {missing > 0 && !declareBankruptcy.allowed && <HintCard id="divida" />}
      {/* Vai até a borda do painel: parada antes dela, deixava aparecer embaixo um fio do que rola por trás. */}
      <div className="sticky -bottom-3.5 -mb-3.5 mt-3 flex flex-wrap justify-center gap-2.5 bg-papel pb-3.5 deitado:mt-2 mesa:-bottom-4 mesa:-mb-4 mesa:pb-4">
        {isAutomatic ? (
          <button type="button" className="botao botao-esmeralda" disabled={locked} onClick={() => setConfirming('raise')}>
            Resolver por mim
          </button>
        ) : (
          <button
            type="button"
            className="botao botao-esmeralda"
            disabled={locked || !payDebt.allowed}
            onClick={() => send({ type: 'PAY_DEBT' })}
          >
            Pagar dívida
          </button>
        )}
        <button type="button" className="botao botao-papel" onClick={onTrade}>
          Negociar
        </button>
        {declareBankruptcy.allowed && (
          <button type="button" className="botao botao-coral" disabled={locked} onClick={() => setConfirming('bankruptcy')}>
            Declarar falência
          </button>
        )}
      </div>
      {confirming === 'raise' && isAutomatic && (
        <ConfirmModal
          title="Resolver por mim?"
          text={`O jogo ${plan.deed}${places}. A dívida fica paga, e sobram ${formatMoney(me.cash + (plan.amount ?? 0) - debt.amount)}.`}
          confirmLabel="Resolver e pagar"
          cancelLabel="Quero escolher"
          onClose={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            send({ type: 'RAISE_AND_PAY' });
          }}
        />
      )}
      {confirming === 'bankruptcy' && (
        <ConfirmModal
          title="Declarar falência?"
          text={`Você sai da partida e tudo o que tem passa para ${creditor}. Não dá para desfazer.`}
          confirmLabel="Declarar falência"
          cancelLabel="Continuar tentando"
          onClose={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            send({ type: 'DECLARE_BANKRUPTCY' });
          }}
        />
      )}
    </PanelShell>
  );
}
