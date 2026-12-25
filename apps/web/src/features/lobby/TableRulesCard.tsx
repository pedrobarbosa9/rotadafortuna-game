import { createRuleset, presetOf } from '@rota/game-engine';
import type { RoomSettings } from '@rota/shared';
import { Disclosure } from '../../components/Disclosure';
import { useAsync } from '../../hooks/useAsync';
import { updateSettings } from '../../services/client';
import { HelpButton } from '../help/HelpButton';
import { RulesForm } from './RulesForm';
import { WatchInvite } from './WatchInvite';
import { durationText, ruleFacts, settingsSummary, type RuleFact } from './settingsText';

interface TableRulesCardProps {
  settings: RoomSettings;
  isHost: boolean;
  code: string;
  spectators: number;
}

/**
 * Regras da mesa. O anfitrião vê os controles, e os outros, o que está escolhido: botões que
 * não respondem ocupariam três telas de celular. A mudança pede nova confirmação de cada um.
 */
export function TableRulesCard({ settings, isHost, code, spectators }: TableRulesCardProps) {
  const { pending, run } = useAsync();
  const facts = ruleFacts(settings.rules);
  const unusual = facts.filter(({ usual }) => usual !== null);

  return (
    <section className="sobre-papel rounded-xl bg-papel p-5 text-tinta">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Regras da mesa</h2>
        <HelpButton ruleset={createRuleset(settings.rules)} className="botao botao-papel botao-compacto" label="Ver regras" />
      </div>
      <p className="mt-1 leading-snug font-semibold" data-resumo-regras>
        {settingsSummary(settings)}
      </p>

      {isHost ? (
        <RulesForm settings={settings} disabled={pending} onChange={(next) => run(() => updateSettings(next))} />
      ) : (
        <div className="mt-2 space-y-1.5 text-sm leading-snug text-tinta-media">
          <p>{presetOf(settings.rules).description}</p>
          <p>{durationText(settings)}</p>
          <p>O anfitrião escolhe. Se algo mudar, você confirma de novo.</p>
        </div>
      )}

      {unusual.length > 0 && (
        <div className="mt-4 border-t-2 border-papel-sombra pt-3">
          <h3 className="text-sm font-bold">Diferente da Clássica</h3>
          <Facts facts={unusual} />
        </div>
      )}
      {!isHost && (
        <Disclosure title={unusual.length > 0 ? 'Os outros valores' : 'Todos os valores'}>
          <Facts facts={facts.filter(({ usual }) => usual === null)} />
        </Disclosure>
      )}
      {!isHost && settings.allowsSpectators && <WatchInvite code={code} spectators={spectators} />}
    </section>
  );
}

function Facts({ facts }: { facts: RuleFact[] }) {
  return (
    <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
      {facts.map(({ label, value, usual }) => (
        <div key={label} data-regra={label}>
          <dt className="leading-tight text-tinta-media">{label}</dt>
          <dd className="leading-tight font-bold">
            {value}
            {usual && <span className="block text-xs font-semibold text-tinta-media">Na Clássica: {usual}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
