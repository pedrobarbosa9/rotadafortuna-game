import { useEffect, useState } from 'react';
import { OpeningRoom } from '../components/CardPage';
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
  // Ao voltar de um replay, a partida da sala leva um instante para chegar.
  const hasGame = useClient((state) => state.game !== null && state.local === null);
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
    if (room.status === 'LOBBY') return <LobbyPage room={room} myId={session.playerId} />;
    return hasGame ? <TablePage /> : <OpeningRoom code={code} />;
  }
  if (resuming || !online) {
    return <OpeningRoom code={code} />;
  }
  return <JoinPage key={code} code={code} />;
}
