import { MIN_DECISION_MS, RULESETS } from '@rota/game-engine';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  TIME_LIMIT_OPTIONS,
  formatMoney,
  type RoomSettings,
  type RulesetId,
} from '@rota/shared';
import type { ReactNode } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { updateSettings } from '../../services/client';
import { HelpButton } from '../help/HelpButton';
import { durationLabel } from './settingsText';

interface SettingsEditorProps {
  settings: RoomSettings;
  isHost: boolean;
  playerCount: number;
}

/** Regras da mesa. Todos veem; só o anfitrião muda, e a mudança pede nova confirmação de cada um. */
export function SettingsEditor({ settings, isHost, playerCount }: SettingsEditorProps) {
  const { pending, run } = useAsync();
  const locked = !isHost || pending;
  const change = (partial: Partial<RoomSettings>): void => run(() => updateSettings({ ...settings, ...partial }));
  const { economy } = RULESETS[settings.rulesetId];

  return (
    <section className="sobre-papel rounded-xl bg-papel p-5 text-tinta">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Regras da mesa</h2>
        <HelpButton economy={economy} className="botao botao-papel botao-compacto" />
      </div>
      {!isHost && <p className="text-sm text-tinta-media">O anfitrião escolhe. Se algo mudar, você confirma de novo.</p>}

      <Choice label="Modo">
        {(Object.keys(RULESETS) as RulesetId[]).map((id) => (
          <Option key={id} active={settings.rulesetId === id} disabled={locked} onClick={() => change({ rulesetId: id })}>
            {RULESETS[id].name}
          </Option>
        ))}
      </Choice>
      <p className="mt-1.5 text-sm leading-snug text-tinta-media">{RULESETS[settings.rulesetId].description}</p>

      <Choice label="Duração">
        {[null, ...TIME_LIMIT_OPTIONS].map((minutes) => (
          <Option
            key={minutes ?? 'livre'}
            active={settings.timeLimitMinutes === minutes}
            disabled={locked}
            onClick={() => change({ timeLimitMinutes: minutes })}
          >
            {durationLabel(minutes)}
          </Option>
        ))}
      </Choice>
      <p className="mt-1.5 text-sm leading-snug text-tinta-media">
        {settings.timeLimitMinutes === null
          ? 'Vence a última pessoa que não falir. Não há hora para acabar, e pode passar de duas horas: para terminar em hora certa, escolha um tempo.'
          : `Quando o tempo acabar, as dívidas são pagas e vence o maior patrimônio, com construções a ${economy.buildingSalePercent}% do que custaram. A primeira decisão do turno tem ${economy.decisionMs / 1000} segundos; as outras usam o que sobrar, com pelo menos ${MIN_DECISION_MS / 1000}.${settings.rulesetId === 'leilao' ? ` Depois de um leilão, são sempre ${MIN_DECISION_MS / 1000}.` : ''}`}
      </p>

      <Choice label="Máximo de jogadores">
        {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((count) => (
          <Option
            key={count}
            active={settings.maxPlayers === count}
            disabled={locked || count < playerCount}
            onClick={() => change({ maxPlayers: count })}
          >
            {count}
          </Option>
        ))}
      </Choice>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t-2 border-tinta pt-3 text-sm">
        <Fact label="Dinheiro inicial" value={formatMoney(economy.startingCash)} />
        <Fact label="Salário por volta" value={formatMoney(economy.salary)} />
        <Fact label="Construção" value="Grupo completo, por igual" />
        <Fact label="Estoque do banco" value={`${economy.houseStock} casas e ${economy.hotelStock} hotéis`} />
        <Fact label="Hipoteca" value={`${economy.mortgagePercent}% do preço`} />
        <Fact label="Resgate" value={`Hipoteca mais ${economy.redeemInterestPercent}%`} />
      </dl>
    </section>
  );
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-4" role="group" aria-label={label}>
      <p className="mb-1.5 text-sm font-bold">{label}</p>
      <div className="flex flex-wrap gap-1.5 toque:gap-2">{children}</div>
    </div>
  );
}

interface OptionProps {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Option({ active, disabled, onClick, children }: OptionProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-md border-2 px-3 text-sm font-bold toque:min-h-11 toque:min-w-11 ${
        active ? 'border-tinta bg-tinta text-papel' : 'border-papel-sombra hover:border-tinta disabled:border-papel-sombra disabled:text-tinta-media'
      }`}
    >
      {children}
    </button>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-tinta-media">{label}</dt>
      <dd className="leading-tight font-bold">{value}</dd>
    </div>
  );
}
