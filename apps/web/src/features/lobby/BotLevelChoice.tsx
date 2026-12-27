import { BOT_LEVELS, type BotLevel } from '@rota/shared';
import { useAsync } from '../../hooks/useAsync';
import { setBotLevel } from '../../services/client';
import { Choice, Option } from './Choice';

const LEVELS: Record<BotLevel, { name: string; effect: string }> = {
  CALM: { name: 'Tranquilos', effect: 'Deixam passar metade das compras e aceitam trocas um pouco piores para eles. Bom para aprender ou jogar leve.' },
  SHARP: { name: 'Espertos', effect: 'Jogam para ganhar, com o que está à vista de todos.' },
};

/** No lobby e, para quem joga sozinho com bots, também no meio da partida. */
export function BotLevelChoice({ current }: { current: BotLevel }) {
  const { pending, run } = useAsync();
  return (
    <Choice label="Nível dos bots" effect={LEVELS[current].effect}>
      {BOT_LEVELS.map((level) => (
        <Option key={level} active={current === level} disabled={pending} onClick={() => run(() => setBotLevel(level))}>
          {LEVELS[level].name}
        </Option>
      ))}
    </Choice>
  );
}
