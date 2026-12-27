import { PRESETS, presetOf, worthGoalOf } from '@rota/game-engine';
import { GOAL_PERCENT_OPTIONS, TIME_LIMIT_OPTIONS, type RoomSettings, type TableRules } from '@rota/shared';
import { Disclosure } from '../../components/Disclosure';
import { Choice, Option } from './Choice';
import { TABLE_RULES, durationLabel, durationText, shortMoney, type RuleText } from './settingsText';

interface RulesFormProps {
  settings: RoomSettings;
  disabled: boolean;
  /** Já com todas as regras abertas, para quem pediu para personalizar. */
  startsOpen?: boolean;
  onChange: (settings: RoomSettings) => void;
}

/** Um conjunto pronto e, a partir dele, cada regra. Quem confere os limites é o servidor. */
export function RulesForm({ settings, disabled, startsOpen, onChange }: RulesFormProps) {
  const { rules, timeLimitMinutes, goalPercent } = settings;
  const current = presetOf(rules);
  const change = (partial: Partial<TableRules>): void => onChange({ ...settings, rules: { ...rules, ...partial } });

  const renderRule = ({ rule, label, effect, choices, show }: RuleText) => {
    const value = rules[rule];
    // Um valor aceito pelo servidor pode não estar entre os botões: ele aparece mesmo assim, no lugar dele.
    const options = choices.includes(value) ? choices : [...choices, value].sort((a, b) => Number(a) - Number(b));
    return (
      <Choice key={rule} label={label} effect={typeof effect === 'string' ? effect : effect(value)}>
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
      <Disclosure title="Personalizar" detail="Meta, leilão, onde construir, festa e dinheiro" startsOpen={startsOpen}>
        <Choice
          label="Meta de patrimônio"
          effect={
            goalPercent === null
              ? 'Com uma meta, vence quem começar a própria vez com esse patrimônio.'
              : `Vence quem começar a própria vez com esse patrimônio${timeLimitMinutes === null ? '' : ', se o tempo não acabar antes'}. Quem chega à meta ainda precisa segurá-la por uma volta.${rules.startingTitles > 0 ? ' O valor dos títulos do começo é somado à meta.' : ''}`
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
        {/* Sem relógio não há prazo nenhum para escolher. */}
        {TABLE_RULES.filter(({ rule }) => rule !== 'decisionSeconds' || timeLimitMinutes !== null).map(renderRule)}
      </Disclosure>
    </>
  );
}
