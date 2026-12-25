import { ReplayError } from '@rota/game-engine';
import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CardPage } from '../components/CardPage';
import { closeReplay, openReplayFile } from '../features/replay/player';
import { navigate } from '../hooks/useRoute';
import { useClient } from '../services/store';
import { TablePage } from './TablePage';

/** Uma partida terminada, jogada por jogada. Tudo acontece neste navegador, a partir do arquivo ou da sala. */
export function ReplayPage() {
  const isOpen = useClient((state) => state.local?.kind === 'replay' && state.game !== null);
  return isOpen ? <OpenReplay /> : <ReplayPicker />;
}

function OpenReplay() {
  useEffect(() => closeReplay, []);
  return <TablePage />;
}

function ReplayPicker() {
  const [problem, setProblem] = useState<string | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const open = async (file: File): Promise<void> => {
    setIsOpening(true);
    setProblem(null);
    try {
      await openReplayFile(file);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Não foi possível abrir o arquivo.';
      const isOldFile = error instanceof ReplayError;
      setProblem(isOldFile ? `${reason} Se a partida é de uma versão anterior do jogo, as regras podem ter mudado desde então.` : reason);
      setIsOpening(false);
    }
  };
  return (
    <CardPage>
      <h1 className="text-2xl font-extrabold">Rever uma partida</h1>
      <p className="mt-2 leading-snug">
        Abra o arquivo que você salvou no fim de uma partida. Ele não é enviado a lugar nenhum: a partida é refeita aqui, no seu aparelho.
      </p>
      {problem && (
        <p role="alert" className="mt-3 border-2 border-coral px-3 py-2 leading-snug font-bold text-coral">
          {problem}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label="Arquivo do replay"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Escolher o mesmo arquivo outra vez também precisa avisar.
          event.target.value = '';
          if (file) void open(file);
        }}
      />
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" className="botao botao-ouro" disabled={isOpening} onClick={() => input.current?.click()}>
          <FolderOpen className="size-5" aria-hidden="true" />
          {isOpening ? 'Preparando…' : 'Escolher arquivo'}
        </button>
        <button type="button" className="botao botao-papel" onClick={() => navigate('/')}>
          Ir para o início
        </button>
      </div>
    </CardPage>
  );
}
