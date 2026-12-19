import { useEffect, useState } from 'react';
import { resumeRoom } from '../services/client';
import { tabSession } from '../services/sessionStorage';
import { useClient } from '../services/store';
import { JoinPage } from './JoinPage';
import { LobbyPage } from './LobbyPage';
import { TablePage } from './TablePage';

/** Decide o que mostrar no endereço da sala: retomar, entrar, esperar no lobby ou jogar. */
export function RoomPage({ code }: { code: string }) {
  const session = useClient((state) => state.session);
  const room = useClient((state) => state.room);
  const hasGame = useClient((state) => state.game !== null);
  const online = useClient((state) => state.connection === 'online');
  const [resuming, setResuming] = useState(() => tabSession(code) !== null);
  const isHere = session?.code === code;

  useEffect(() => {
    if (!resuming || !online || isHere) return;
    const saved = tabSession(code);
    // Se a sessão não valer mais, a tela de entrada explica a situação da sala.
    const attempt = saved ? resumeRoom(saved) : Promise.resolve();
    attempt.catch(() => undefined).finally(() => setResuming(false));
  }, [resuming, online, isHere, code]);

  if (isHere && room) {
    return room.status !== 'LOBBY' && hasGame ? <TablePage /> : <LobbyPage room={room} myId={session.playerId} />;
  }
  if (resuming || !online) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-lg" role="status">
        Abrindo a sala {code}…
      </main>
    );
  }
  return <JoinPage key={code} code={code} />;
}
