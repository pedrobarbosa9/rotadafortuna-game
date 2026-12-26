import { PRESETS, presetOf } from '@rota/game-engine';
import type { RoomSettings } from '@rota/shared';
import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { Choice, Option } from '../lobby/Choice';
import { RulesForm } from '../lobby/RulesForm';
import { settingsSummary } from '../lobby/settingsText';

interface RulesPickerProps {
  settings: RoomSettings;
  onChange: (settings: RoomSettings) => void;
}

/** As regras antes de criar a sala: um toque para um conjunto pronto, e uma janela para mudar o resto. */
export function RulesPicker({ settings, onChange }: RulesPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const current = presetOf(settings.rules);
  return (
    <>
      <Choice label="Regras da partida" isPaired>
        {PRESETS.map(({ id, name, timeLimitMinutes, rules }) => (
          <Option key={id} active={id === current.id} disabled={false} onClick={() => onChange({ ...settings, timeLimitMinutes, goalPercent: null, rules })}>
            {name}
          </Option>
        ))}
        <Option active={current.id === 'personalizada'} disabled={false} onClick={() => setIsOpen(true)}>
          Personalizar
        </Option>
      </Choice>
      {isOpen && (
        <Modal title="Regras da partida" onClose={() => setIsOpen(false)} width="34rem">
          <div className="px-5 pt-1 pb-5">
            <p className="leading-snug font-semibold">{settingsSummary(settings)}</p>
            <RulesForm settings={settings} disabled={false} startsOpen onChange={onChange} />
            <button type="button" className="botao botao-ouro mt-5 w-full" onClick={() => setIsOpen(false)}>
              Usar estas regras
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
