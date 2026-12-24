import { actingPlayerId } from '@rota/game-engine';
import { GraduationCap } from 'lucide-react';
import { useEffect } from 'react';
import { useGame, useMyId } from '../../hooks/useGame';
import { navigate } from '../../hooks/useRoute';
import { useClient } from '../../services/store';
import { startLesson, useLessonStep } from './lesson';
import { LESSON } from './script';

/**
 * Um passo de cada vez, junto da decisão, sem cobrir a mesa. O contorno no botão certo vem do CSS: a página diz qual
 * jogada é esperada, e cada botão, qual jogada faz.
 */
export function LessonGuide() {
  const isLesson = useClient((state) => state.local?.kind === 'lesson');
  return isLesson ? <Guide /> : null;
}

function Guide() {
  const game = useGame();
  const myId = useMyId();
  const busy = useClient((state) => state.scene.busy);
  const step = useLessonStep();
  const isMyTurn = !busy && actingPlayerId(game) === myId;
  const current = isMyTurn ? LESSON[step] : undefined;
  const target = current?.expects;

  useEffect(() => {
    if (!target) return;
    document.documentElement.dataset.licao = target;
    return () => {
      delete document.documentElement.dataset.licao;
    };
  }, [target]);

  const isDone = isMyTurn && step === LESSON.length;
  const text = isDone
    ? 'Pronto: você já andou, comprou, construiu, pagou aluguel e saiu da detenção. O resto se aprende jogando.'
    : (current?.text ?? LESSON[step - 1]?.meanwhile);
  return (
    <section
      aria-label="Lição"
      className="sobre-papel w-full max-w-md rounded-xl border-2 border-dashed border-tinta bg-ouro px-3.5 py-2.5 text-tinta"
    >
      <p className="flex items-center gap-1.5 text-sm font-bold" data-licao-passo={step}>
        <GraduationCap className="size-4" aria-hidden="true" />
        {isDone ? 'Lição completa' : `Passo ${Math.min(step + 1, LESSON.length)} de ${LESSON.length}`}
      </p>
      <p className="mt-0.5 leading-snug font-semibold" role="status">
        {text}
      </p>
      {isDone && (
        <div className="mt-2.5 flex flex-wrap gap-2.5">
          <button type="button" className="botao botao-papel botao-compacto" onClick={() => navigate('/')}>
            Criar uma partida
          </button>
          <button type="button" className="botao botao-papel botao-compacto" onClick={startLesson}>
            Repetir a lição
          </button>
        </div>
      )}
    </section>
  );
}
