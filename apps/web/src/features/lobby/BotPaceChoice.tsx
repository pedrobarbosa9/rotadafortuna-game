import { BOT_DELAY_OPTIONS, type RoomSettings } from '@rota/shared';
import { useAsync } from '../../hooks/useAsync';
import { setBotPace } from '../../services/client';
import { Choice, Option } from './Choice';

/** O mesmo no lobby e no meio da partida. */
export function BotPaceChoice({ current }: { current: RoomSettings['botDelayMs'] }) {
  const { pending, run } = useAsync();
  return (
    <Choice label="Ritmo dos bots" effect="A espera antes de cada jogada deles. Com 0,5 s, dados e peões também andam na metade do tempo, para todos.">
      {BOT_DELAY_OPTIONS.map((delay) => (
        <Option key={delay} active={current === delay} disabled={pending} onClick={() => run(() => setBotPace(delay))}>
          {(delay / 1_000).toLocaleString('pt-BR')} s
        </Option>
      ))}
    </Choice>
  );
}
