import { BOT_DELAY_OPTIONS, MAX_PLAYERS, MIN_PLAYERS, type RoomSettings } from '@rota/shared';
import { useAsync } from '../../hooks/useAsync';
import { updateSettings } from '../../services/client';
import { Choice, Option } from './Choice';
import { PasswordEditor } from './PasswordEditor';
import { WatchInvite } from './WatchInvite';

interface RoomOptionsProps {
  settings: RoomSettings;
  hasPassword: boolean;
  playerCount: number;
  hasBots: boolean;
  code: string;
  spectators: number;
}

/** O que é da sala e não do jogo: quem entra, quem assiste e o ritmo dos bots. Só o anfitrião vê. */
export function RoomOptions({ settings, hasPassword, playerCount, hasBots, code, spectators }: RoomOptionsProps) {
  const { pending, run } = useAsync();
  const change = (partial: Partial<RoomSettings>): void => run(() => updateSettings({ ...settings, ...partial }));

  return (
    <section className="sobre-papel rounded-xl bg-papel p-5 text-tinta">
      <h2 className="text-xl font-extrabold">Sala</h2>
      <PasswordEditor hasPassword={hasPassword} />

      <Choice label="Máximo de jogadores">
        {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((count) => (
          <Option
            key={count}
            active={settings.maxPlayers === count}
            disabled={pending || count < playerCount}
            onClick={() => change({ maxPlayers: count })}
          >
            {count}
          </Option>
        ))}
      </Choice>

      {hasBots && (
        <Choice label="Ritmo dos bots" effect="A espera antes de cada jogada deles. Com 0,5 s, dados e peões também andam na metade do tempo, para todos.">
          {BOT_DELAY_OPTIONS.map((delay) => (
            <Option key={delay} active={settings.botDelayMs === delay} disabled={pending} onClick={() => change({ botDelayMs: delay })}>
              {(delay / 1_000).toLocaleString('pt-BR')} s
            </Option>
          ))}
        </Choice>
      )}

      <Choice label="Quem só quer assistir">
        {[false, true].map((allows) => (
          <Option
            key={String(allows)}
            active={settings.allowsSpectators === allows}
            disabled={pending}
            onClick={() => change({ allowsSpectators: allows })}
          >
            {allows ? 'Pode, com o link' : 'Não pode'}
          </Option>
        ))}
      </Choice>
      {settings.allowsSpectators && <WatchInvite code={code} spectators={spectators} />}
    </section>
  );
}
