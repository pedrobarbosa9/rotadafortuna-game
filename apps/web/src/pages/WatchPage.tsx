import { ROOM_PASSWORD, type RemovalReason, type RoomView } from '@rota/shared';
import { Bot } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CardPage, OpeningRoom } from '../components/CardPage';
import { PasswordField } from '../components/PasswordField';
import { PawnIcon } from '../components/art/PawnIcon';
import { settingsSummary } from '../features/lobby/settingsText';
import { useAsync } from '../hooks/useAsync';
import { navigate, roomPath } from '../hooks/useRoute';
import { RequestError, watchRoom } from '../services/client';
import { useClient } from '../services/store';
import { TablePage } from './TablePage';

const ENDINGS: Partial<Record<RemovalReason, string>> = {
  SPECTATORS_OFF: 'O anfitrião fechou a sala para quem só assiste.',
  CLOSED: 'Todos saíram, e a sala acabou.',
};

/** A mesa de quem só assiste: vê tudo o que é público e não decide nada. */
export function WatchPage({ code }: { code: string }) {
  const isHere = useClient((state) => state.watching?.code === code);
  const room = useClient((state) => state.room);
  const hasGame = useClient((state) => state.game !== null && state.local === null);
  const online = useClient((state) => state.connection === 'online');
  const ending = useClient((state) => (state.removal?.code === code ? ENDINGS[state.removal.reason] : undefined));
  const [refusal, setRefusal] = useState<RequestError | null>(null);
  const isWaiting = !isHere && !refusal && !ending;

  useEffect(() => {
    if (!isWaiting || !online) return;
    let active = true;
    watchRoom({ code }).catch((error: unknown) => {
      if (active) setRefusal(error instanceof RequestError ? error : new RequestError('INTERNAL', 'Não foi possível abrir a sala.'));
    });
    return () => {
      active = false;
    };
  }, [isWaiting, online, code]);

  if (isHere && room) {
    if (room.status === 'LOBBY') return <WaitingRoom room={room} />;
    return hasGame ? <TablePage /> : <OpeningRoom code={code} />;
  }
  if (refusal?.code === 'PASSWORD_REQUIRED') return <PasswordForm code={code} />;
  const problem = ending ?? refusal?.message;
  if (!problem) return <OpeningRoom code={code} />;
  return (
    <CardPage>
      <h1 className="text-2xl font-extrabold">Sala {code}</h1>
      <p className="mt-2 leading-snug" role="alert">
        {problem}
      </p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {!ending && (
          <button type="button" className="botao botao-ouro" onClick={() => setRefusal(null)}>
            Tentar de novo
          </button>
        )}
        <button type="button" className="botao botao-papel" onClick={() => navigate('/')}>
          Ir para o início
        </button>
      </div>
    </CardPage>
  );
}

function PasswordForm({ code }: { code: string }) {
  const [password, setPassword] = useState('');
  const { pending, run } = useAsync();
  const watch = (event: FormEvent): void => {
    event.preventDefault();
    run(() => watchRoom({ code, password }));
  };
  return (
    <CardPage>
      <h1 className="text-2xl leading-tight font-extrabold">Sala com senha</h1>
      <p className="mt-1 leading-snug">Também para assistir é preciso a senha. Quem convidou você sabe qual é.</p>
      <form onSubmit={watch} className="mt-3">
        <label htmlFor="senha" className="font-bold">
          Senha da sala
        </label>
        <PasswordField id="senha" value={password} onChange={setPassword} />
        <button type="submit" className="botao botao-ouro mt-3 w-full" disabled={pending || password.length < ROOM_PASSWORD.min}>
          Assistir
        </button>
      </form>
    </CardPage>
  );
}

function WaitingRoom({ room }: { room: RoomView }) {
  const host = room.players.find(({ id }) => id === room.hostId);
  const hasSeat = room.players.length < room.settings.maxPlayers;
  return (
    <CardPage>
      <h1 className="text-2xl leading-tight font-extrabold">Mesa de {host?.name}</h1>
      <p className="mt-1 text-sm font-semibold text-tinta-media">{settingsSummary(room.settings)}.</p>
      <p className="mt-3 leading-snug" role="status">
        A partida ainda não começou. Ela aparece aqui sozinha assim que começar.
      </p>
      <ul className="mt-4 flex flex-wrap gap-2" aria-label="Participantes">
        {room.players.map((player) => (
          <li key={player.id} className="flex items-center gap-1.5 rounded-lg bg-papel-sombra py-1 pr-3 pl-1.5 font-bold">
            <PawnIcon pawn={player.pawn} color={player.color} className="size-8" />
            {player.name}
            {player.isBot && <Bot className="size-4" aria-label="Bot" />}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2.5">
        {hasSeat && (
          <button type="button" className="botao botao-ouro" onClick={() => navigate(roomPath(room.code))}>
            Entrar para jogar
          </button>
        )}
        <button type="button" className="botao botao-papel" onClick={() => navigate('/')}>
          Parar de assistir
        </button>
      </div>
    </CardPage>
  );
}
