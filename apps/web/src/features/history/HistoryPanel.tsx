import type { GameEvent } from '@rota/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PLAYER_HEX } from '../../components/art/palette';
import { useAsync } from '../../hooks/useAsync';
import { useGame } from '../../hooks/useGame';
import { loadOlderHistory } from '../../services/client';
import { useClient } from '../../services/store';
import { describeEvent, type EventLine, type EventScene } from './describeEvent';
import { describeStreak, foldStreaks } from './streakText';

const TONES = { neutral: '', good: 'text-[#8fe0bd]', bad: 'text-[#ffb3a3]' };
const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

interface Line {
  event: GameEvent;
  line: EventLine;
}

/** Dez casas seguidas são uma notícia, e não dez: a sequência ocupa uma linha, com o total. */
function linesOf(piece: GameEvent[], scene: EventScene): Line[] {
  const streak = describeStreak(piece, scene);
  if (streak) return [{ event: piece[0]!, line: streak }];
  return piece.flatMap((event) => {
    const line = describeEvent(event, scene);
    return line ? [{ event, line }] : [];
  });
}

/** Histórico em tempo real. Acompanha o fim da lista, a menos que a pessoa tenha rolado para ler. */
export function HistoryPanel({ className = '' }: { className?: string }) {
  const game = useGame();
  const { players } = game;
  const history = useClient((state) => state.history);
  const list = useRef<HTMLOListElement>(null);
  const followsEnd = useRef(true);
  const [exhausted, setExhausted] = useState(false);
  const { pending, run } = useAsync();

  useEffect(() => {
    const element = list.current;
    if (element && followsEnd.current) element.scrollTop = element.scrollHeight;
  }, [history]);

  const lines = useMemo(() => foldStreaks(history).flatMap((piece) => linesOf(piece, game)), [history, game]);

  // O resto do histórico mora no servidor, que não sabe de uma partida deste navegador.
  const isLocal = useClient((state) => state.local !== null);
  const hasOlder = !isLocal && !exhausted && (history[0]?.seq ?? 1) > 1;
  return (
    <ol
      ref={list}
      onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
        followsEnd.current = scrollHeight - scrollTop - clientHeight < 40;
      }}
      tabIndex={0}
      aria-label="Histórico da partida"
      className={`rolagem overflow-y-auto overscroll-contain text-sm leading-snug ${className}`}
    >
      {hasOlder && (
        <li className="pb-2">
          <button
            type="button"
            className="botao botao-mesa botao-compacto w-full"
            disabled={pending}
            onClick={() => run(async () => setExhausted(!(await loadOlderHistory())))}
          >
            {pending ? 'Carregando…' : 'Ver jogadas anteriores'}
          </button>
        </li>
      )}
      {lines.map(({ event, line }) => {
        if (event.type === 'TURN_STARTED') {
          return (
            <li key={event.seq} className="mt-3 mb-1 flex items-center gap-2 text-xs font-bold text-nevoa">
              <span>{line.text}</span>
              <span className="h-px flex-1 bg-mesa-linha" />
              <time>{timeFormat.format(event.at)}</time>
            </li>
          );
        }
        const actor = line.actorId ? players[line.actorId] : undefined;
        return (
          <li
            key={event.seq}
            className={`border-l-4 py-0.5 pl-2.5 ${TONES[line.tone]}`}
            style={{ borderColor: actor ? PLAYER_HEX[actor.color] : 'transparent' }}
          >
            {line.text}
          </li>
        );
      })}
    </ol>
  );
}
