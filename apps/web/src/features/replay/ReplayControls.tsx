import { ChartLine, ChevronFirst, ChevronLast, Pause, Play, StepBack, StepForward } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useGame } from '../../hooks/useGame';
import { useIsDesk } from '../../hooks/useMediaQuery';
import { useClient } from '../../services/store';
import { SPEEDS, pause, play, seek, setSpeed, stepBy, turnBy } from './player';
import { SLIDER_WIDTH, WorthChart } from './WorthChart';

/** Toca a partida como ela foi. Ocupa o lugar da decisão, porque aqui não há nenhuma a tomar. */
export function ReplayControls() {
  const game = useGame();
  const replay = useClient((state) => state.replay);
  // No celular o gráfico cobriria parte do tabuleiro: só aparece a pedido.
  const [hasChart, setHasChart] = useState(useIsDesk());
  if (!replay) return null;
  const { position, last, turnStarts, worth, isPlaying, speed } = replay;
  const where = `Turno ${game.turn} de ${turnStarts.length}, vez de ${game.players[game.currentPlayerId]!.name}`;
  return (
    <section
      aria-label="Controles do replay"
      className="sobre-papel w-full max-w-sm rounded-xl border-2 border-tinta bg-papel px-3.5 pt-2.5 pb-3 text-tinta"
    >
      <p className="text-center text-sm leading-tight font-bold" data-replay={position}>
        {game.phase === 'GAME_OVER' ? `Fim: venceu ${game.players[game.result!.winnerId]!.name}` : where}
      </p>
      {hasChart && (
        <div className="mt-1.5">
          <WorthChart worth={worth} last={last} turnStarts={turnStarts} position={position} onPick={seek} height={112} fadesFuture />
        </div>
      )}
      <input
        type="range"
        className={`mt-1.5 block h-6 accent-cobalto toque:h-9 ${hasChart ? SLIDER_WIDTH : 'w-full'}`}
        aria-label="Jogada"
        aria-valuetext={where}
        min={0}
        max={last}
        value={position}
        onChange={(event) => seek(Number(event.target.value))}
      />
      <div className="mt-1 flex items-center justify-center gap-1.5">
        <Control label="Turno anterior" disabled={position === 0} onClick={() => turnBy(-1)}>
          <ChevronFirst className="size-5" aria-hidden="true" />
        </Control>
        <Control label="Jogada anterior" disabled={position === 0} onClick={() => stepBy(-1)}>
          <StepBack className="size-4.5" aria-hidden="true" />
        </Control>
        <button
          type="button"
          className="botao botao-ouro size-12 p-0"
          aria-label={isPlaying ? 'Pausar' : position === last ? 'Tocar do começo' : 'Tocar'}
          onClick={() => (isPlaying ? pause() : void play())}
        >
          {isPlaying ? <Pause className="size-6" aria-hidden="true" /> : <Play className="size-6" aria-hidden="true" />}
        </button>
        <Control label="Próxima jogada" disabled={position === last} onClick={() => stepBy(1)}>
          <StepForward className="size-4.5" aria-hidden="true" />
        </Control>
        <Control label="Próximo turno" disabled={position === last} onClick={() => turnBy(1)}>
          <ChevronLast className="size-5" aria-hidden="true" />
        </Control>
        <button
          type="button"
          className="botao botao-papel botao-compacto ml-1 min-w-12 px-2"
          aria-label={`Velocidade: ${speed} vezes. Mudar`}
          onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed as 1) + 1) % SPEEDS.length]!)}
        >
          {speed}×
        </button>
        <button
          type="button"
          className="botao botao-papel botao-compacto min-w-10 px-2"
          aria-label="Gráfico do patrimônio"
          title="Gráfico do patrimônio"
          aria-pressed={hasChart}
          onClick={() => setHasChart(!hasChart)}
        >
          <ChartLine className="size-4.5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

interface ControlProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Control({ label, disabled, onClick, children }: ControlProps) {
  return (
    <button type="button" className="botao botao-papel botao-compacto min-w-10 px-2" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}
