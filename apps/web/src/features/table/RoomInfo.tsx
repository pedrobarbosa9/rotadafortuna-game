import { LANDS, ownsGroup, rankPlayers } from '@rota/game-engine';
import { formatMoney, type Money } from '@rota/shared';
import { Copy, Download, Eye, Hotel, House, LogOut, X } from 'lucide-react';
import { useState } from 'react';
import { ConfirmModal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMe, useMyId } from '../../hooks/useGame';
import { navigate } from '../../hooks/useRoute';
import { leaveRoom } from '../../services/client';
import { copyInvite, copyWatchLink } from '../../services/share';
import { useClient } from '../../services/store';
import { ProposeEndButton } from '../ending/ProposeEndButton';
import { goalProgress } from '../goal/goal';
import { HelpButton } from '../help/HelpButton';
import { MuteButton } from '../preferences/MuteButton';
import { PreferencesButton } from '../preferences/PreferencesButton';
import { returnPath, saveReplayFile } from '../replay/player';
import { MatchClock } from './MatchClock';

/** `percent` é nulo para quem só assiste: a meta já está escrita ao lado. */
function goalText(percent: number | null, worthGoal: Money): string {
  if (percent === null) return 'Vence quem começar a própria vez com ela.';
  return percent === 100 ? 'Na meta: vença começando a próxima vez com ela.' : `${percent}% da meta de ${formatMoney(worthGoal)}.`;
}

/** O que decide a partida pelo relógio ou pela meta, com a mesma conta que o servidor fará. Quem assiste vê só a meta. */
function MyStanding() {
  const game = useGame();
  const myId = useMyId();
  const { worthGoal, clock, ruleset } = game;
  const isPlaying = game.players[myId]?.status === 'ACTIVE';
  if (!isPlaying && worthGoal === null) return null;
  const standings = rankPlayers(game);
  const mine = standings.find(({ playerId }) => playerId === myId);
  const percent = goalProgress(game, myId);
  return (
    <div className="rounded-lg bg-mesa-alta px-3 py-2">
      <p className="flex items-center justify-between gap-3">
        <span>{isPlaying ? 'Seu patrimônio' : 'Meta de patrimônio'}</span>
        <span className="dinheiro text-base text-papel">{formatMoney(isPlaying ? mine!.netWorth : worthGoal!)}</span>
      </p>
      {/* Duas linhas: no notebook com seis na mesa, uma a mais tira um saldo da vista. O resto está na janela de cada pessoa. */}
      <p className="mt-0.5 text-xs leading-snug font-normal">
        {worthGoal !== null && `${goalText(percent, worthGoal)} `}
        {isPlaying && clock && `${mine!.place}º de ${standings.length} se o tempo acabasse agora. `}
        {(worthGoal === null || !clock) && `Construções contam por ${ruleset.economy.buildingSalePercent}% do que custaram.`}
      </p>
    </div>
  );
}

/** Regras, código, relógio e estoque do banco. */
export function RoomInfo() {
  const game = useGame();
  const { ruleset, clock } = game;
  const hasGoal = game.worthGoal !== null && game.phase !== 'GAME_OVER';
  const isBuilding = LANDS.some(({ id, groupId }) => {
    const { ownerId, level } = game.properties[id]!;
    return level > 0 || (ownerId !== null && ownsGroup(game, ownerId, groupId));
  });
  return (
    <div className="space-y-2.5 text-sm font-semibold text-nevoa">
      <TableTitle />
      <div className="flex items-center justify-between gap-3">
        <HelpButton
          ruleset={ruleset}
          className="flex flex-row-reverse items-center gap-1.5 rounded whitespace-nowrap toque:min-h-11 hover:text-ouro"
          label={`Partida ${ruleset.name.toLowerCase()}`}
          description={`Partida ${ruleset.name.toLowerCase()}. Ver as regras`}
        />
        <span className="flex items-center gap-3">
          {clock && <MatchClock timer={clock} />}
          <MuteButton className="grid place-items-center rounded toque:size-11 hover:text-ouro" />
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <PreferencesButton className="flex items-center gap-1.5 rounded whitespace-nowrap toque:min-h-11 hover:text-ouro" />
        <ProposeEndButton />
      </div>
      {(clock || hasGoal) && <MyStanding />}
      {isBuilding && <BankStock />}
    </div>
  );
}

/** Peças que restam. Só interessa quando alguém já pode construir: até lá, seria mais um número na tela. */
function BankStock() {
  const { bank } = useGame();
  return (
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
  );
}

const TITLE_BUTTON =
  'flex items-center gap-1.5 rounded text-[0.95rem] toque:min-h-11 font-bold whitespace-nowrap text-papel hover:text-ouro';

/** Que mesa é esta e como sair dela. */
function TableTitle() {
  const local = useClient((state) => state.local);
  const isWatching = useClient((state) => state.watching !== null);
  const room = useClient((state) => state.room);
  if (local?.kind === 'lesson') {
    return (
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.95rem] font-bold text-papel">Lição</span>
        <CloseButton label="Sair da lição" to="/" />
      </div>
    );
  }
  if (local) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[0.95rem] font-bold text-papel">Replay</span>
          <CloseButton label="Fechar" to={returnPath()} />
        </div>
        <button type="button" className={TITLE_BUTTON} onClick={saveReplayFile}>
          <Download className="size-4" aria-hidden="true" />
          Salvar arquivo
        </button>
        <p className="text-xs leading-snug font-normal">O arquivo leva os apelidos da mesa. Para rever depois, abra-o em “Rever uma partida”.</p>
      </div>
    );
  }
  const code = room?.code ?? '';
  const count = room?.spectators ?? 0;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          className={TITLE_BUTTON}
          onClick={() => void (isWatching ? copyWatchLink(code) : copyInvite(code))}
          aria-label={`Sala ${code}. Copiar link${isWatching ? ' para assistir' : ''}`}
        >
          Sala {code}
          <Copy className="size-4" aria-hidden="true" />
        </button>
        {isWatching ? <CloseButton label="Parar de assistir" to="/" /> : <LeaveButton />}
      </div>
      {room?.settings.allowsSpectators && (
        <button type="button" className={`${TITLE_BUTTON} text-sm`} onClick={() => void copyWatchLink(code)}>
          <Eye className="size-4" aria-hidden="true" />
          {count === 0 ? 'Convidar para assistir' : count === 1 ? '1 pessoa assistindo' : `${count} pessoas assistindo`}
          {count > 0 && <span className="sr-only">. Copiar link para assistir</span>}
        </button>
      )}
    </>
  );
}

/** Sai de uma mesa em que não se tem lugar: não há o que confirmar. */
function CloseButton({ label, to }: { label: string; to: string }) {
  return (
    <button type="button" className="botao botao-mesa botao-compacto whitespace-nowrap" onClick={() => navigate(to)}>
      <X className="size-4" aria-hidden="true" />
      {label}
    </button>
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
