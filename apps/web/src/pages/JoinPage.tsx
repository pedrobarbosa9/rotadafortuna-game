import { NAME_MAX_LENGTH, ROOM_PASSWORD, type RemovalReason, type RoomPreview } from '@rota/shared';
import { Bot, Eye } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CardPage } from '../components/CardPage';
import { PawnIcon } from '../components/art/PawnIcon';
import { PasswordField } from '../components/PasswordField';
import { PrivacyNote } from '../components/PrivacyNote';
import { settingsSummary } from '../features/lobby/settingsText';
import { useAsync } from '../hooks/useAsync';
import { navigate, watchPath } from '../hooks/useRoute';
import { RequestError, joinRoom, peekRoom, resumeRoom } from '../services/client';
import { lastName, savedSession } from '../services/sessionStorage';
import { useClient } from '../services/store';

const REMOVALS: Record<RemovalReason, string> = {
  KICKED: 'O anfitrião tirou você desta sala.',
  IDLE: 'A mesa seguiu sem você, depois de esperar uma jogada por tempo demais.',
  SPECTATORS_OFF: 'O anfitrião fechou a sala para quem só assiste.',
  CLOSED: 'Todos saíram, e a sala acabou.',
};

type Lookup =
  | { status: 'loading' }
  | { status: 'found'; preview: RoomPreview }
  /** `isFinal`: o servidor respondeu que a sala não existe, e insistir não muda nada. */
  | { status: 'error'; message: string; isFinal: boolean };

/** Quem chega pelo link vê a mesa antes de entrar: quem está, que regras valem, se há vaga. */
export function JoinPage({ code }: { code: string }) {
  const [lookup, setLookup] = useState<Lookup>({ status: 'loading' });
  const [name, setName] = useState(lastName);
  const [password, setPassword] = useState('');
  const { pending, run } = useAsync();
  const previous = savedSession(code);
  const removal = useClient((state) => (state.removal?.code === code ? state.removal.reason : null));

  // `attempt` muda a cada entrada recusada: a mesa pode ter enchido ou começado desde a última olhada.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    peekRoom(code)
      .then((preview) => active && setLookup({ status: 'found', preview }))
      .catch((error: unknown) => {
        const message = error instanceof RequestError ? error.message : 'Não foi possível abrir a sala.';
        const isFinal = error instanceof RequestError && (error.code === 'ROOM_NOT_FOUND' || error.code === 'INVALID_PAYLOAD');
        if (active) setLookup({ status: 'error', message, isFinal });
      });
    return () => {
      active = false;
    };
  }, [code, attempt]);

  if (lookup.status === 'loading') return <CardPage>Procurando a sala {code}…</CardPage>;
  if (lookup.status === 'error') {
    return (
      <CardPage>
        <h1 className="text-2xl font-extrabold">Sala {code}</h1>
        <p className="mt-2 leading-snug" role="alert">
          {lookup.message}
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {!lookup.isFinal && (
            <button
              type="button"
              className="botao botao-ouro"
              onClick={() => {
                setLookup({ status: 'loading' });
                setAttempt((count) => count + 1);
              }}
            >
              Tentar de novo
            </button>
          )}
          <button type="button" className={`botao ${lookup.isFinal ? 'botao-ouro' : 'botao-papel'}`} onClick={() => navigate('/')}>
            Ir para o início
          </button>
        </div>
      </CardPage>
    );
  }

  const { preview } = lookup;
  // Com senha, o servidor só conta quem está na mesa a quem já entrou. A falta de vaga aparece depois de acertar.
  const vacancies = preview.hasPassword ? null : preview.settings.maxPlayers - preview.players.length;
  const canJoin = preview.status === 'LOBBY' && vacancies !== 0;
  const canWatch = preview.hasPassword ? preview.allowsSpectators : preview.settings.allowsSpectators;
  const join = (event: FormEvent): void => {
    event.preventDefault();
    run(async () => {
      try {
        await joinRoom({ code, name, ...(preview.hasPassword ? { password } : {}) });
      } catch (error) {
        if (error instanceof RequestError && error.code === 'WRONG_PASSWORD') {
          document.querySelector<HTMLInputElement>('#senha')?.select();
        }
        setAttempt((count) => count + 1);
        throw error;
      }
    });
  };

  return (
    <CardPage>
      {removal && (
        <p role="alert" className="mb-4 border-2 border-coral px-3 py-2 leading-snug font-bold text-coral">
          {REMOVALS[removal]}
        </p>
      )}
      {preview.hasPassword ? (
        <>
          <h1 className="text-2xl leading-tight font-extrabold">Sala com senha</h1>
          {canJoin && <p className="mt-1 leading-snug">Além do código {code}, esta mesa pede uma senha. Quem convidou você sabe qual é.</p>}
        </>
      ) : (
        <>
          <h1 className="text-2xl leading-tight font-extrabold">Mesa de {preview.hostName}</h1>
          <p className="mt-1 text-sm font-semibold text-tinta-media">
            {settingsSummary(preview.settings)}.{' '}
            {preview.status === 'LOBBY' && (vacancies === 1 ? 'Resta 1 vaga.' : `Restam ${vacancies} vagas.`)}
          </p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {preview.players.map((player) => (
              <li key={player.name} className="flex items-center gap-1.5 rounded-lg bg-papel-sombra py-1 pr-3 pl-1.5 font-bold">
                <PawnIcon pawn={player.pawn} color={player.color} className="size-8" />
                {player.name}
                {player.isBot && <Bot className="size-4" aria-label="Bot" />}
              </li>
            ))}
          </ul>
        </>
      )}

      {previous && (
        <div className="mt-5 border-t-2 border-papel-sombra pt-4">
          <p className="leading-snug">Você já tem um lugar nesta mesa.</p>
          <button
            type="button"
            className="botao botao-ouro mt-2 w-full"
            disabled={pending}
            onClick={() => run(() => resumeRoom(previous))}
          >
            Voltar como {previous.name}
          </button>
        </div>
      )}

      {canJoin ? (
        <form onSubmit={join} className="mt-5 border-t-2 border-papel-sombra pt-4">
          <label htmlFor="apelido" className="font-bold">
            {previous ? 'Ou entre com outro apelido' : 'Seu apelido'}
          </label>
          <input
            id="apelido"
            className="campo mt-1.5"
            value={name}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="nickname"
            onChange={(event) => setName(event.target.value)}
          />
          {preview.hasPassword && (
            <div className="mt-3">
              <label htmlFor="senha" className="font-bold">
                Senha da sala
              </label>
              <PasswordField id="senha" value={password} onChange={setPassword} />
            </div>
          )}
          <button
            type="submit"
            className={`botao mt-3 w-full ${previous ? 'botao-papel' : 'botao-ouro'}`}
            disabled={pending || name.trim().length < 2 || (preview.hasPassword && password.length < ROOM_PASSWORD.min)}
          >
            Entrar em partida
          </button>
          <PrivacyNote className="mt-3" />
        </form>
      ) : (
        !previous && (
          <p className="mt-5 border-t-2 border-papel-sombra pt-4 leading-snug">
            {preview.status === 'LOBBY'
              ? 'A mesa está completa. Peça ao anfitrião para abrir mais uma vaga.'
              : preview.status === 'FINISHED'
                ? 'Essa partida já terminou. Peça ao anfitrião para abrir uma nova com a mesma mesa.'
                : 'A partida já começou e não aceita novos jogadores.'}
          </p>
        )
      )}
      {canWatch && (
        <button type="button" className="botao botao-papel mt-3 w-full" onClick={() => navigate(watchPath(code))}>
          <Eye className="size-5" aria-hidden="true" />
          Só assistir
        </button>
      )}
    </CardPage>
  );
}
