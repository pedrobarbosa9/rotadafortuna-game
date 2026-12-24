import { actingPlayerId, getTitle } from '@rota/game-engine';
import { formatMoney, type PublicGameState } from '@rota/shared';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { useServerNow } from '../../hooks/useNow';
import { removeAbsent } from '../../services/client';
import { useClient } from '../../services/store';

function activity(game: PublicGameState, name: string): string {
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

const clock = (ms: number): string => {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** A escolha é de qualquer participante e não tem volta: o texto diz isso, e o botão pede dois cliques. */
function CanSkip({ name }: { name: string }) {
  return `Vocês podem continuar esperando ou seguir em frente. Nesse caso, ${name} sai da partida de vez, e os bens voltam ao banco.`;
}

/** Quem caiu não é jogado por ninguém. Passado o prazo, a mesa pode decidir seguir sem a pessoa. */
export function AbsentNotice({ playerId, name }: { playerId: string; name: string }) {
  const removableAt = useClient(
    (state) => state.room?.players.find((player) => player.id === playerId)?.removableAt ?? null,
  );
  const now = useServerNow(500);
  const { pending, run } = useAsync();
  if (removableAt === null) return null;
  const left = removableAt - now;
  return (
    <div className="sobre-papel w-full max-w-sm rounded-xl border-2 border-tinta bg-papel p-4 text-center text-tinta">
      <p className="font-bold">{name} está sem conexão</p>
      <p className="mt-1 text-sm leading-snug text-tinta-media">
        {left > 0
          ? `O lugar fica guardado. Em ${clock(left)} vocês poderão seguir sem essa pessoa.`
          : <CanSkip name={name} />}
      </p>
      {left <= 0 && (
        <ConfirmTap
          className="botao botao-coral botao-compacto mt-3"
          disabled={pending}
          onConfirm={() => run(() => removeAbsent(playerId))}
        >
          Seguir sem {name}
        </ConfirmTap>
      )}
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

export function WaitingPanel() {
  const game = useGame();
  const myId = useMyId();
  const actingId = actingPlayerId(game);
  const acting = actingId ? game.players[actingId] : undefined;
  const isAbsent = useClient(
    (state) => state.room?.players.find((player) => player.id === actingId)?.connected === false,
  );
  const idleAt = useClient((state) => state.idleAt);
  const now = useServerNow(1_000);
  if (!acting) return null;
  if (isAbsent) return <AbsentNotice playerId={acting.id} name={acting.name} />;
  if (idleAt !== null && now >= idleAt) return <IdleNotice playerId={acting.id} name={acting.name} />;
  return (
    <div className="text-center">
      <p className="text-lg font-semibold">{activity(game, acting.name)}</p>
      {game.players[myId]?.status !== 'ACTIVE' && (
        <p className="mt-1 text-sm text-white/85">Você está assistindo ao restante da partida.</p>
      )}
    </div>
  );
}
