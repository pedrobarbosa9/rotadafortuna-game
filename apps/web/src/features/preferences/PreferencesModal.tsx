import { useEffect, useId, useState } from 'react';
import { FLOOR_ART, FloorPattern } from '../../components/art/floors';
import { Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { hasMusic, useTrackName } from '../../services/music';
import { canKeepAwake } from '../../services/keepAwake';
import { noticesProblem, turnNoticesOff, turnNoticesOn } from '../../services/notices';
import { FLOORS, setAudible, setPreferences, usePreferences } from '../../services/preferences';
import { sampleSound } from '../../services/sound';
import { useClient } from '../../services/store';
import { canVibrate, vibrateFor } from '../../services/vibration';
import { HintSettings } from '../help/HintSettings';
import { BotLevelChoice } from '../lobby/BotLevelChoice';
import { BotPaceChoice } from '../lobby/BotPaceChoice';

/** O que muda só neste aparelho. */
export function PreferencesModal({ onClose }: { onClose: () => void }) {
  const { sound, music, muted, boldPatterns, fastMotion, keepAwake, vibration } = usePreferences();
  const hasSeat = useClient((state) => state.session !== null);
  // No lobby, quem hospeda já tem esta escolha à vista.
  const botDelayMs = useClient(({ room, session }) =>
    room?.status === 'PLAYING' && room.hostId === session?.playerId && room.players.some(({ isBot, playedByBot }) => isBot || playedByBot)
      ? room.settings.botDelayMs
      : null,
  );
  // Só para quem joga sozinho com eles, como no servidor.
  const botLevel = useClient(({ room }) => (botDelayMs !== null && room!.players.filter(({ isBot }) => !isBot).length === 1 ? room!.settings.botLevel : null));
  const track = useTrackName();
  const isInRoom = useClient(({ room, local }) => room !== null || local !== null);
  // Entre uma música e outra há um silêncio: sem dizer isso, quem a liga ali acha que não funcionou.
  const isPaused = isInRoom && music && !muted;
  const musicText = track ? `Baixinha, na sala e durante a partida. Agora: ${track.toLowerCase()}.` : `Baixinha, na sala e durante a partida.${isPaused ? ' A próxima já vem.' : ''}`;
  return (
    <Modal title="Preferências" onClose={onClose} width="28rem">
      <div className="px-5 pt-1 pb-6 leading-snug">
        {botDelayMs !== null && (
          <div className="mb-5">
            {botLevel && <BotLevelChoice current={botLevel} />}
            <BotPaceChoice current={botDelayMs} />
          </div>
        )}
        <p className="text-tinta-media">{botDelayMs === null ? 'Valem' : 'As outras valem'} só neste aparelho.</p>
        <div className="mt-3 divide-y-2 divide-papel-sombra border-y-2 border-papel-sombra">
          <Toggle
            label="Som"
            text="Dados, dinheiro, obras, sua vez e o que mais acontece na mesa."
            isOn={sound && !muted}
            onChange={(isOn) => {
              setAudible('sound', isOn);
              // Este toque é o que o navegador exige para liberar o som. Ouvir um confirma que ligou.
              if (isOn) void sampleSound('vez');
            }}
          />
          {hasMusic() && (
            <Toggle label="Música" text={musicText} isOn={music && !muted} onChange={(isOn) => setAudible('music', isOn)} />
          )}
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
        <FloorChoice />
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

/** Só enfeita. O nome vai escrito: de longe, em um botão, os desenhos se parecem. */
function FloorChoice() {
  const { floor: current } = usePreferences();
  const id = useId();
  return (
    <div className="mt-4" role="group" aria-label="Piso da mesa">
      <p className="mb-1.5 font-bold">Piso da mesa</p>
      <div className="grid grid-cols-3 gap-2">
        {FLOORS.map((floor) => (
          <button
            key={floor}
            type="button"
            aria-pressed={floor === current}
            onClick={() => setPreferences({ floor })}
            className={`overflow-hidden rounded-lg border-2 text-xs font-bold ${floor === current ? 'border-tinta bg-ouro' : 'border-papel-sombra hover:border-tinta'}`}
          >
            <svg className="block h-12 w-full bg-cobalto" aria-hidden="true">
              <defs>
                <FloorPattern id={`${id}-${floor}`} floor={floor} />
              </defs>
              <rect width="200%" height="200%" transform="scale(0.6)" fill={`url(#${id}-${floor})`} />
            </svg>
            <span className="block py-1.5">{FLOOR_ART[floor].name}</span>
          </button>
        ))}
      </div>
    </div>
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
