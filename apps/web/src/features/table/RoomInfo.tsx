import { rankPlayers, timeLeft } from '@rota/game-engine';
import { formatMoney, type Timer } from '@rota/shared';
import { Copy, Hotel, House, LogOut, Timer as TimerIcon } from 'lucide-react';
import { useState } from 'react';
import { ConfirmModal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMe, useMyId } from '../../hooks/useGame';
import { useServerNow } from '../../hooks/useNow';
import { navigate } from '../../hooks/useRoute';
import { leaveRoom } from '../../services/client';
import { copyInvite } from '../../services/share';
import { useClient } from '../../services/store';
import { HelpButton } from '../help/HelpButton';

function GameClock({ timer }: { timer: Timer }) {
  const left = Math.ceil(timeLeft(timer, useServerNow(500)) / 1000);
  const hours = Math.floor(left / 3600);
  const minutes = String(Math.floor((left % 3600) / 60)).padStart(hours > 0 ? 2 : 1, '0');
  const seconds = String(left % 60).padStart(2, '0');
  return (
    <span className={`flex items-center gap-1.5 ${left <= 60 ? 'text-ouro' : ''}`}>
      <TimerIcon className="size-4" aria-hidden="true" />
      <span className="dinheiro text-base">
        {hours > 0 ? `${hours}:` : ''}
        {minutes}:{seconds}
      </span>
      {timer.runningSince === null && 'em pausa'}
    </span>
  );
}

/** O que decide a partida quando o tempo acaba, com a mesma conta que o servidor fará. */
function MyStanding() {
  const game = useGame();
  const myId = useMyId();
  if (game.players[myId]?.status !== 'ACTIVE') return null;
  const standings = rankPlayers(game);
  const { place, netWorth } = standings.find(({ playerId }) => playerId === myId)!;
  return (
    <div className="rounded-lg bg-mesa-alta px-3 py-2">
      <p className="flex items-center justify-between gap-3">
        <span>Seu patrimônio</span>
        <span className="dinheiro text-base text-papel">{formatMoney(netWorth)}</span>
      </p>
      <p className="mt-0.5 text-xs leading-snug font-normal">
        {place}º de {standings.length} se o tempo acabasse agora. Construções contam por{' '}
        {game.ruleset.economy.buildingSalePercent}% do que custaram.
      </p>
    </div>
  );
}

/** Modo, código, relógio e estoque do banco. */
export function RoomInfo() {
  const game = useGame();
  const code = useClient((state) => state.room?.code ?? '');
  const { bank, ruleset, clock } = game;
  return (
    <div className="space-y-2.5 text-sm font-semibold text-nevoa">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          className="flex items-center gap-1.5 rounded text-[0.95rem] toque:min-h-11 font-bold whitespace-nowrap text-papel hover:text-ouro"
          onClick={() => void copyInvite(code)}
          aria-label={`Sala ${code}. Copiar link`}
        >
          Sala {code}
          <Copy className="size-4" aria-hidden="true" />
        </button>
        <LeaveButton />
      </div>
      <div className="flex items-center justify-between gap-3">
        <HelpButton
          economy={ruleset.economy}
          className="flex flex-row-reverse items-center gap-1.5 rounded whitespace-nowrap toque:min-h-11 hover:text-ouro"
          label={`Modo ${ruleset.name.toLowerCase()}`}
          description={`Modo ${ruleset.name.toLowerCase()}. Ver as regras`}
        />
        {clock && <GameClock timer={clock} />}
      </div>
      {clock && <MyStanding />}
      <div className="flex items-center justify-between gap-3 rounded-lg bg-mesa-alta px-3 py-2">
        <span>Estoque do banco</span>
        <span className="flex gap-4 text-papel">
          <span className="flex items-center gap-1.5">
            <House className="size-4" aria-hidden="true" />
            <span className="dinheiro text-base">{bank.houses}</span>
            <span className="sr-only">casas</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Hotel className="size-4" aria-hidden="true" />
            <span className="dinheiro text-base">{bank.hotels}</span>
            <span className="sr-only">hotéis</span>
          </span>
        </span>
      </div>
    </div>
  );
}

function LeaveButton() {
  const game = useGame();
  const me = useMe();
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useAsync();
  const isPlaying = me?.status === 'ACTIVE' && game.phase !== 'GAME_OVER';
  const leave = (): void =>
    run(async () => {
      await leaveRoom();
      navigate('/');
    });
  return (
    <>
      <button
        type="button"
        className="botao botao-mesa botao-compacto"
        disabled={pending}
        onClick={() => (isPlaying ? setConfirming(true) : leave())}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {isPlaying ? 'Abandonar' : 'Sair'}
      </button>
      {confirming && (
        <ConfirmModal
          title="Abandonar a partida?"
          text="Seus títulos voltam ao banco e você não poderá retornar. Para só fazer uma pausa, feche a aba: seu lugar fica guardado."
          confirmLabel="Abandonar"
          cancelLabel="Continuar jogando"
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            leave();
          }}
        />
      )}
    </>
  );
}
