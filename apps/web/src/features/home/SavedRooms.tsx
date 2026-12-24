import type { RoomStatus } from '@rota/shared';
import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { navigate, roomPath } from '../../hooks/useRoute';
import { RequestError, peekRoom, resumeRoom } from '../../services/client';
import { forgetSession, savedSessions, type SavedSession } from '../../services/sessionStorage';
import { useClient } from '../../services/store';

const MAX_SHOWN = 3;
/** Uma partida terminada não espera por ninguém. */
const SITUATIONS: Partial<Record<RoomStatus, string>> = { LOBBY: 'esperando começar', PLAYING: 'em andamento' };

interface SavedRoom {
  session: SavedSession;
  situation: string;
}

async function lookUp(session: SavedSession): Promise<SavedRoom | null> {
  try {
    const situation = SITUATIONS[(await peekRoom(session.code)).status];
    return situation ? { session, situation } : null;
  } catch (error) {
    if (error instanceof RequestError && error.code === 'ROOM_NOT_FOUND') forgetSession(session.code);
    return null;
  }
}

/** Mesas em que esta pessoa tem um lugar guardado neste navegador. Voltar não pode depender de reencontrar o convite. */
export function SavedRooms() {
  const online = useClient((state) => state.connection === 'online');
  const { pending, run } = useAsync();
  const [rooms, setRooms] = useState<SavedRoom[]>([]);

  useEffect(() => {
    if (!online) return;
    let active = true;
    void Promise.all(savedSessions().slice(0, MAX_SHOWN).map(lookUp)).then((found) => {
      if (active) setRooms(found.filter((room) => room !== null));
    });
    return () => {
      active = false;
    };
  }, [online]);

  if (rooms.length === 0) return null;
  const goBack = (session: SavedSession): void =>
    run(async () => {
      try {
        await resumeRoom(session);
      } catch (error) {
        setRooms((known) => known.filter((room) => room.session !== session));
        throw error;
      }
      navigate(roomPath(session.code));
    });
  return (
    <section aria-labelledby="mesas-guardadas" className="mb-4 border-b-2 border-papel-sombra pb-4">
      <h2 id="mesas-guardadas" className="font-bold">
        {rooms.length === 1 ? 'Seu lugar está guardado' : 'Seus lugares estão guardados'}
      </h2>
      <ul className="mt-1.5 space-y-2">
        {rooms.map(({ session, situation }) => (
          <li key={session.code}>
            <button type="button" className="botao botao-esmeralda w-full" disabled={pending || !online} onClick={() => goBack(session)}>
              <Undo2 className="size-5 shrink-0" aria-hidden="true" />
              <span className="text-left leading-tight">
                Voltar à sala {session.code}
                <span className="block text-sm font-semibold">
                  como {session.name}, {situation}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
