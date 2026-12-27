import { actingPlayerId, getTitle } from '@rota/game-engine';
import { formatMoney, type PublicGameState } from '@rota/shared';
import { Bot } from 'lucide-react';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { useServerNow } from '../../hooks/useNow';
import { letBotPlay, removeAbsent } from '../../services/client';
import { useClient } from '../../services/store';
import { EndBotsButton } from '../ending/EndBotsButton';
import { clockText } from '../table/clockTime';
import { onlyBotsRemain } from '../ending/ending';
import { turnQueueText } from './turnQueue';

function activity(game: PublicGameState, name: string): string {
  if (game.openFestival && game.phase !== 'DEBT_RESOLUTION') return `${name} pode levar a festa para um título.`;
  switch (game.phase) {
    case 'WAITING_FOR_ROLL':
      return `${name} vai lançar os dados.`;
    case 'JAIL_DECISION':
      return `${name} decide como sair da detenção.`;
    case 'WAITING_FOR_PURCHASE_DECISION':
      return `${name} decide se compra ${getTitle(game.pendingPurchase!).name}.`;
    case 'DEBT_RESOLUTION':
      return `${name} levanta recursos para pagar ${formatMoney(game.debts[0]!.amount)}.`;
    default:
      return `${name} organiza o turno antes de passar a vez.`;
  }
}

/** A escolha é de qualquer participante e não tem volta: o texto diz isso, e o botão pede dois cliques. */
function CanSkip({ name }: { name: string }) {
  return `Vocês podem continuar esperando ou seguir em frente. Nesse caso, ${name} sai da partida de vez, e os bens voltam ao banco.`;
}

/**
 * Passado o prazo, a mesa decide: esperar, deixar um bot no lugar ou seguir sem a pessoa. O bot vem primeiro porque tem
 * volta. Na partida com tempo é o contrário: a hora de acabar já está marcada, e o lugar vazio atrasa quem ficou.
 */
export function AbsentNotice({ playerId, name }: { playerId: string; name: string }) {
  const removableAt = useClient(
    (state) => state.room?.players.find((player) => player.id === playerId)?.removableAt ?? null,
  );
  const isTimed = useGame().clock !== null;
  const now = useServerNow(500);
  const { pending, run } = useAsync();
  if (removableAt === null) return null;
  const left = removableAt - now;
  const skip = (
    <ConfirmTap
      key="seguir"
      className={`botao botao-compacto ${isTimed ? 'botao-coral' : 'botao-papel'}`}
      disabled={pending}
      onConfirm={() => run(() => removeAbsent(playerId))}
    >
      Seguir sem {name}
    </ConfirmTap>
  );
  const bot = (
    <button
      key="bot"
      type="button"
      className={`botao botao-compacto ${isTimed ? 'botao-papel' : 'botao-ouro'}`}
      disabled={pending}
      onClick={() => run(() => letBotPlay(playerId))}
    >
      <Bot className="size-4" aria-hidden="true" />
      Deixar um bot jogar
    </button>
  );
  return (
    <div className="sobre-papel w-full max-w-sm rounded-xl border-2 border-tinta bg-papel p-4 text-center text-tinta">
      <p className="font-bold">{name} está sem conexão</p>
      <p className="mt-1 text-sm leading-snug text-tinta-media">
        {left > 0
          ? `O lugar fica guardado. Em ${clockText(left)} vocês poderão pôr um bot no lugar ou seguir sem essa pessoa.`
          : `Vocês podem continuar esperando. Um bot joga por ${name} até a volta. Seguindo sem, ${name} sai da partida de vez, e os bens voltam ao banco.`}
      </p>
      {left <= 0 && <div className="mt-3 flex flex-wrap justify-center gap-2">{isTimed ? [skip, bot] : [bot, skip]}</div>}
    </div>
  );
}

/** Conectado, mas sem agir. Só aparece quando a mesa já pode decidir. */
function IdleNotice({ playerId, name }: { playerId: string; name: string }) {
  const { pending, run } = useAsync();
  return (
    <div className="sobre-papel w-full max-w-sm rounded-xl border-2 border-tinta bg-papel p-4 text-center text-tinta">
      <p className="font-bold">{name} está sem agir</p>
      <p className="mt-1 text-sm leading-snug text-tinta-media">
        <CanSkip name={name} />
      </p>
      <ConfirmTap
        className="botao botao-coral botao-compacto mt-3"
        disabled={pending}
        onConfirm={() => run(() => removeAbsent(playerId))}
      >
        Seguir sem {name}
      </ConfirmTap>
    </div>
  );
}

/** `busy`: a mesa ainda anima o que os outros fizeram. O quanto falta para a vez fica na tela; o resto espera. */
export function WaitingPanel({ busy }: { busy: boolean }) {
  const game = useGame();
  const myId = useMyId();
  const actingId = actingPlayerId(game);
  const acting = actingId ? game.players[actingId] : undefined;
  const seats = useClient((state) => state.room?.players);
  const seat = seats?.find((player) => player.id === actingId);
  const idleAt = useClient((state) => state.idleAt);
  const now = useServerNow(1_000);
  const isWatching = useClient((state) => state.watching !== null);
  if (!acting) return null;
  // Quem faliu e só vê bots tem o que decidir em qualquer momento: o botão não some a cada animação.
  if (!isWatching && onlyBotsRemain(game, myId, seats)) {
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-sm text-white/95">Só restam bots em jogo.</p>
        <EndBotsButton />
      </div>
    );
  }
  const isAway = seat !== undefined && !seat.connected && !seat.playedByBot;
  const queue = turnQueueText(game, myId);
  if (busy) {
    if (isWatching || !queue) return null;
    // O texto continua ocupando a linha: a de baixo não pode pular a cada animação.
    return (
      <div className="text-center">
        <p className="invisible text-lg font-semibold text-balance">{activity(game, acting.name)}</p>
        <p className="mt-1 text-sm text-white/95">{queue}</p>
      </div>
    );
  }
  if (isWatching) {
    return (
      <div className="text-center">
        <p className="text-lg font-semibold text-balance">{activity(game, acting.name)}</p>
        <p className="mt-1 text-sm text-white/95">
          {isAway ? `${acting.name} está sem conexão. Quem joga decide quanto esperar.` : 'Você está assistindo.'}
        </p>
      </div>
    );
  }
  if (isAway) return <AbsentNotice playerId={acting.id} name={acting.name} />;
  if (idleAt !== null && now >= idleAt) return <IdleNotice playerId={acting.id} name={acting.name} />;
  return (
    <div className="text-center">
      <p className="text-lg font-semibold text-balance">{activity(game, acting.name)}</p>
      <p className="mt-1 text-sm text-white/95">{queue ?? 'Você está assistindo ao restante da partida.'}</p>
    </div>
  );
}
