import { createRuleset } from '@rota/game-engine';
import { BOT_DELAY_OPTIONS, MAX_PLAYERS, MIN_PLAYERS, type RoomSettings } from '@rota/shared';
import { Eye } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { updateSettings } from '../../services/client';
import { copyWatchLink } from '../../services/share';
import { HelpButton } from '../help/HelpButton';
import { Choice, Option } from './Choice';
import { RulesForm } from './RulesForm';
import { ruleFacts, settingsSummary } from './settingsText';

interface SettingsEditorProps {
  settings: RoomSettings;
  isHost: boolean;
  playerCount: number;
  hasBots: boolean;
  code: string;
  spectators: number;
}

/** Regras da mesa. Todos veem; só o anfitrião muda, e a mudança pede nova confirmação de cada um. */
export function SettingsEditor({ settings, isHost, playerCount, hasBots, code, spectators }: SettingsEditorProps) {
  const { pending, run } = useAsync();
  const locked = !isHost || pending;
  const change = (next: RoomSettings): void => run(() => updateSettings(next));

  return (
    <section className="sobre-papel rounded-xl bg-papel p-5 text-tinta">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Regras da mesa</h2>
        <HelpButton ruleset={createRuleset(settings.rules)} className="botao botao-papel botao-compacto" label="Ver regras" />
      </div>
      <p className="mt-1 leading-snug font-semibold" data-resumo-regras>
        {settingsSummary(settings)}
      </p>
      {!isHost && <p className="mt-1 text-sm text-tinta-media">O anfitrião escolhe. Se algo mudar, você confirma de novo.</p>}

      <RulesForm settings={settings} disabled={locked} onChange={change} />

      <Choice label="Máximo de jogadores">
        {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((count) => (
          <Option
            key={count}
            active={settings.maxPlayers === count}
            disabled={locked || count < playerCount}
            onClick={() => change({ ...settings, maxPlayers: count })}
          >
            {count}
          </Option>
        ))}
      </Choice>

      {hasBots && (
        <Choice
          label="Ritmo dos bots"
          effect="Quanto um bot espera antes de jogar, depois que a tela mostra a jogada anterior. Com 0,5 s, dados e peões também andam na metade do tempo, para a mesa toda."
        >
          {BOT_DELAY_OPTIONS.map((delay) => (
            <Option
              key={delay}
              active={settings.botDelayMs === delay}
              disabled={locked}
              onClick={() => change({ ...settings, botDelayMs: delay })}
            >
              {(delay / 1_000).toLocaleString('pt-BR')} s
            </Option>
          ))}
        </Choice>
      )}

      <Choice label="Quem só quer assistir" effect="Quem assiste vê o mesmo que está à vista de todos, não joga e não ocupa lugar.">
        {[false, true].map((allows) => (
          <Option
            key={String(allows)}
            active={settings.allowsSpectators === allows}
            disabled={locked}
            onClick={() => change({ ...settings, allowsSpectators: allows })}
          >
            {allows ? 'Pode, com o link' : 'Não pode'}
          </Option>
        ))}
      </Choice>
      {settings.allowsSpectators && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-semibold">
          <button type="button" className="botao botao-papel botao-compacto" onClick={() => void copyWatchLink(code)}>
            <Eye className="size-4" aria-hidden="true" />
            Copiar link para assistir
          </button>
          <span data-plateia={spectators}>
            {spectators === 0 ? 'Ninguém assistindo' : spectators === 1 ? '1 pessoa assistindo' : `${spectators} pessoas assistindo`}
          </span>
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t-2 border-tinta pt-3 text-sm">
        {ruleFacts(settings.rules).map(({ label, value, usual }) => (
          <div key={label} data-regra={label}>
            <dt className="leading-tight text-tinta-media">{label}</dt>
            <dd className="leading-tight font-bold">
              {value}
              {usual && <span className="block text-xs font-semibold text-coral">Na Clássica: {usual}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
