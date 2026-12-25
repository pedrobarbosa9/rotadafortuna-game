import { MIN_DECISION_MS, PRESETS, createRuleset, presetOf, worthGoalOf } from '@rota/game-engine';
import { GOAL_PERCENT_OPTIONS, TIME_LIMIT_OPTIONS, type RoomSettings, type TableRules } from '@rota/shared';
import { ChevronDown } from 'lucide-react';
import { Choice, Option } from './Choice';
import { AUCTION_RULE, BUILD_RULE, CUSTOM_RULES, durationLabel, shortMoney, type RuleText } from './settingsText';

interface RulesFormProps {
  settings: RoomSettings;
  disabled: boolean;
  onChange: (settings: RoomSettings) => void;
}

function durationText({ timeLimitMinutes, goalPercent, rules }: RoomSettings): string {
  if (timeLimitMinutes === null) {
    if (goalPercent !== null) return 'Sem relógio: a partida acaba na meta, ou quando só uma pessoa não tiver falido.';
    return 'Vence a última pessoa que não falir. Não há hora para acabar, e pode passar de duas horas: para terminar em hora certa, escolha um tempo. Para acabar antes sem olhar o relógio, escolha uma meta.';
  }
  const least = MIN_DECISION_MS / 1000;
  return [
    `Quando o tempo acabar, as dívidas são pagas e vence o maior patrimônio, com construções a ${createRuleset(rules).economy.buildingSalePercent}% do que custaram.`,
    `A primeira decisão do turno tem ${rules.decisionSeconds} segundos; as outras usam o que sobrar, com pelo menos ${least}.`,
    ...(rules.auctionOnDecline ? [`Depois de um leilão, são sempre ${least}.`] : []),
  ].join(' ');
}

/** Um conjunto pronto e, a partir dele, cada regra. Quem confere os limites é o servidor. */
export function RulesForm({ settings, disabled, onChange }: RulesFormProps) {
  const { rules, timeLimitMinutes, goalPercent } = settings;
  const current = presetOf(rules);
  const change = (partial: Partial<TableRules>): void => onChange({ ...settings, rules: { ...rules, ...partial } });

  const renderRule = ({ rule, label, effect, choices, show }: RuleText) => {
    const value = rules[rule];
    // Um valor aceito pelo servidor pode não estar entre os botões: ele aparece mesmo assim.
    const options = choices.includes(value) ? choices : [...choices, value];
    return (
      <Choice key={rule} label={label} effect={effect}>
        {options.map((option) => (
          <Option key={String(option)} active={option === value} disabled={disabled} onClick={() => change({ [rule]: option })}>
            {show(option)}
          </Option>
        ))}
      </Choice>
    );
  };

  return (
    <>
      <Choice label="Conjunto de regras" effect={`${current.name}: ${current.description}`}>
        {PRESETS.map((preset) => (
          <Option
            key={preset.id}
            active={preset.id === current.id}
            disabled={disabled}
            onClick={() => onChange({ ...settings, timeLimitMinutes: preset.timeLimitMinutes, goalPercent: null, rules: preset.rules })}
          >
            {preset.name}
          </Option>
        ))}
      </Choice>
      <Choice label="Duração" effect={durationText(settings)}>
        {[null, ...TIME_LIMIT_OPTIONS].map((minutes) => (
          <Option
            key={minutes ?? 'livre'}
            active={timeLimitMinutes === minutes}
            disabled={disabled}
            onClick={() => onChange({ ...settings, timeLimitMinutes: minutes })}
          >
            {durationLabel(minutes)}
          </Option>
        ))}
      </Choice>
      <Choice
        label="Meta de patrimônio"
        effect={
          goalPercent === null
            ? 'Com uma meta, a partida vira uma corrida: vence quem começar a própria vez com o patrimônio combinado.'
            : `Vence quem começar a própria vez com esse patrimônio${timeLimitMinutes === null ? '' : ', se o tempo não acabar antes'}. Quem chega à meta ainda precisa segurá-la por uma volta.`
        }
      >
        {[null, ...GOAL_PERCENT_OPTIONS].map((percent) => (
          <Option
            key={percent ?? 'livre'}
            active={goalPercent === percent}
            disabled={disabled}
            onClick={() => onChange({ ...settings, goalPercent: percent })}
          >
            {percent === null ? 'Sem meta' : shortMoney(worthGoalOf({ goalPercent: percent, rules })!)}
          </Option>
        ))}
      </Choice>
      {renderRule(AUCTION_RULE)}
      {renderRule(BUILD_RULE)}
      {!disabled && (
        <details className="group mt-4 border-t-2 border-papel-sombra">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 pt-1 font-bold [&::-webkit-details-marker]:hidden">
            Personalizar as outras regras
            <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="-mt-2 pb-2">{CUSTOM_RULES.map(renderRule)}</div>
        </details>
      )}
    </>
  );
}
