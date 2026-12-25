import { useEffect, useId, useState } from 'react';
import { Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { canKeepAwake } from '../../services/keepAwake';
import { noticesProblem, turnNoticesOff, turnNoticesOn } from '../../services/notices';
import { setPreferences, usePreferences } from '../../services/preferences';
import { playSound, wakeSound } from '../../services/sound';
import { useClient } from '../../services/store';
import { canVibrate, vibrateFor } from '../../services/vibration';
import { HintSettings } from '../help/HintSettings';
import { BotPaceChoice } from '../lobby/BotPaceChoice';

/** O que muda só neste aparelho. */
export function PreferencesModal({ onClose }: { onClose: () => void }) {
  const { sound, boldPatterns, fastMotion, keepAwake, vibration } = usePreferences();
  const hasSeat = useClient((state) => state.session !== null);
  // No lobby, quem hospeda já tem esta escolha à vista.
  const botDelayMs = useClient(({ room, session }) =>
    room?.status === 'PLAYING' && room.hostId === session?.playerId && room.players.some(({ isBot, playedByBot }) => isBot || playedByBot)
      ? room.settings.botDelayMs
      : null,
  );
  return (
    <Modal title="Preferências" onClose={onClose} width="28rem">
      <div className="px-5 pt-1 pb-6 leading-snug">
        {botDelayMs !== null && (
          <div className="mb-5">
            <BotPaceChoice current={botDelayMs} />
          </div>
        )}
        <p className="text-tinta-media">{botDelayMs === null ? 'Valem' : 'As outras valem'} só neste aparelho.</p>
        <div className="mt-3 divide-y-2 divide-papel-sombra border-y-2 border-papel-sombra">
          <Toggle
            label="Som"
            text="Dados, sua vez, leilão e dívida."
            isOn={sound}
            onChange={(isOn) => {
              setPreferences({ sound: isOn });
              // Este toque é o que o navegador exige para liberar o som. Ouvir um confirma que ligou.
              wakeSound();
              if (isOn) setTimeout(() => playSound('vez'), 60);
            }}
          />
          <Toggle
            label="Realçar padrões"
            text="Deixa bem mais forte o desenho de cada grupo, para não depender da cor."
            isOn={boldPatterns}
            onChange={(isOn) => setPreferences({ boldPatterns: isOn })}
          />
          <Toggle
            label="Animações rápidas"
            text="Dados e peões na metade do tempo. As cartas continuam na tela até dar para ler."
            isOn={fastMotion}
            onChange={(isOn) => setPreferences({ fastMotion: isOn })}
          />
          {canVibrate() && (
            <Toggle
              label="Vibrar"
              text="Na sua vez, em um leilão e em uma dívida."
              isOn={vibration}
              onChange={(isOn) => {
                setPreferences({ vibration: isOn });
                vibrateFor('vez');
              }}
            />
          )}
          {canKeepAwake() && (
            <Toggle
              label="Manter a tela acesa"
              text="Durante a partida. Com a tela apagada, o celular corta a conexão com a mesa."
              isOn={keepAwake}
              onChange={(isOn) => setPreferences({ keepAwake: isOn })}
            />
          )}
          {hasSeat && <NoticesToggle />}
        </div>
        <HintSettings />
        <p className="mt-4 text-sm text-tinta-media">
          Fontes e bibliotecas de terceiros:{' '}
          <a className="font-bold underline" href="/licencas.txt" target="_blank" rel="noreferrer">
            licenças
          </a>
          .
        </p>
      </div>
    </Modal>
  );
}

function NoticesToggle() {
  const { notices } = usePreferences();
  const { pending, run } = useAsync();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    noticesProblem()
      .then((found) => active && setProblem(found))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return (
    <Toggle
      label="Avisar quando for minha vez"
      text={problem ?? 'Mesmo com o jogo fora da tela: sua vez, proposta, leilão, fim do prazo e fim da partida. O aviso não diz a sala nem quem joga.'}
      isOn={notices && problem === null}
      disabled={pending || problem !== null}
      onChange={(isOn) => run(async () => (isOn ? setProblem(await turnNoticesOn()) : turnNoticesOff()))}
    />
  );
}

interface ToggleProps {
  label: string;
  text: string;
  isOn: boolean;
  disabled?: boolean;
  onChange: (isOn: boolean) => void;
}

function Toggle({ label, text, isOn, disabled = false, onChange }: ToggleProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p id={id} className="font-bold">
          {label}
        </p>
        <p id={`${id}-texto`} className="text-sm text-tinta-media">
          {text}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-labelledby={id}
        aria-describedby={`${id}-texto`}
        disabled={disabled}
        onClick={() => onChange(!isOn)}
        className={`botao botao-compacto min-w-22 shrink-0 ${isOn ? 'botao-esmeralda' : 'botao-papel'}`}
      >
        {isOn ? 'Ligado' : 'Desligado'}
      </button>
    </div>
  );
}
