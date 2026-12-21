import { NAME_MAX_LENGTH, type RemovalReason, type RoomPreview } from '@rota/shared';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Logo } from '../components/art/Logo';
import { PawnIcon } from '../components/art/PawnIcon';
import { PrivacyNote } from '../components/PrivacyNote';
import { settingsSummary } from '../features/lobby/settingsText';
import { useAsync } from '../hooks/useAsync';
import { navigate } from '../hooks/useRoute';
import { RequestError, joinRoom, peekRoom, resumeRoom } from '../services/client';
import { lastName, savedSession } from '../services/sessionStorage';
import { useClient } from '../services/store';

const REMOVALS: Record<RemovalReason, string> = {
  KICKED: 'O anfitrião tirou você desta sala.',
  IDLE: 'A mesa seguiu sem você, depois de esperar uma jogada por tempo demais.',
};

type Lookup = { status: 'loading' } | { status: 'found'; preview: RoomPreview } | { status: 'error'; message: string };

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-ouro p-5 text-tinta">
      <div className="w-full max-w-md">
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate('/');
          }}
          className="inline-block"
        >
          <Logo className="text-5xl" />
        </a>
        <div className="sobre-papel mt-6 rounded-xl border-2 border-tinta bg-papel p-5">{children}</div>
      </div>
    </main>
  );
}

/** Quem chega pelo link vê a mesa antes de entrar: quem está, que regras valem, se há vaga. */
export function JoinPage({ code }: { code: string }) {
  const [lookup, setLookup] = useState<Lookup>({ status: 'loading' });
  const [name, setName] = useState(lastName);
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
        if (active) setLookup({ status: 'error', message });
      });
    return () => {
      active = false;
    };
  }, [code, attempt]);

  if (lookup.status === 'loading') return <Shell>Procurando a sala {code}…</Shell>;
  if (lookup.status === 'error') {
    return (
      <Shell>
        <h1 className="text-2xl font-extrabold">Sala {code}</h1>
        <p className="mt-2 leading-snug">{lookup.message}</p>
        <button type="button" className="botao botao-ouro mt-4" onClick={() => navigate('/')}>
          Ir para o início
        </button>
      </Shell>
    );
  }

  const { preview } = lookup;
  const vacancies = preview.settings.maxPlayers - preview.players.length;
  const canJoin = preview.status === 'LOBBY' && vacancies > 0;
  const join = (event: FormEvent): void => {
    event.preventDefault();
    run(async () => {
      try {
        await joinRoom(code, name);
      } catch (error) {
        setAttempt((count) => count + 1);
        throw error;
      }
    });
  };

  return (
    <Shell>
      {removal && (
        <p role="alert" className="mb-4 border-2 border-coral px-3 py-2 leading-snug font-bold text-coral">
          {REMOVALS[removal]}
        </p>
      )}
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
          </li>
        ))}
      </ul>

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
          <button
            type="submit"
            className={`botao mt-3 w-full ${previous ? 'botao-papel' : 'botao-ouro'}`}
            disabled={pending || name.trim().length < 2}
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
    </Shell>
  );
}
