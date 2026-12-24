import { toPublicState } from '@rota/game-engine';
import type { GameAction, GameState, PlayerId } from '@rota/shared';
import { useSyncExternalStore } from 'react';
import { openLocalTable } from '../../services/client';
import { present, presentNow } from '../../services/presenter';
import { getState, subscribe, toast } from '../../services/store';
import { LESSON, RIVAL, STUDENT, lessonGame, playMove, type LessonStep } from './script';

/** O bot espera o bastante para a jogada dele não se misturar à de quem aprende. */
const RIVAL_DELAY_MS = 900;

let state: GameState;
let step = 0;
/** Trocado a cada recomeço: as jogadas do bot de uma lição abandonada param. */
let run = 0;
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((listener) => listener());

export function startLesson(): void {
  run += 1;
  step = 0;
  const opening = lessonGame(Date.now());
  state = opening.state;
  openLocalTable({ kind: 'lesson', playerId: STUDENT }, answer);
  presentNow(toPublicState(state), opening.events);
  notify();
}

export function stopLesson(): void {
  run += 1;
}

function show(playerId: PlayerId, move: Parameters<typeof playMove>[2]): void {
  const { state: next, events } = playMove(state, playerId, move, Date.now());
  state = next;
  present({ state: toPublicState(next), events, highlights: null, idleAt: null, serverNow: 0 });
}

/** Só a jogada pedida acontece. As outras ficam para a partida de verdade. */
function answer(action: GameAction): boolean {
  const current = LESSON[step];
  if (!current || action.type !== current.expects) {
    toast('Nesta lição, siga o passo indicado. Na partida de verdade, a escolha é sua.');
    return false;
  }
  show(STUDENT, { action, ...(current.dice ? { dice: current.dice } : {}) });
  step += 1;
  notify();
  if (current.reply) void reply(current.reply);
  return true;
}

async function reply(moves: NonNullable<LessonStep['reply']>): Promise<void> {
  const own = run;
  for (const move of moves) {
    await sceneEnd();
    await new Promise((done) => setTimeout(done, RIVAL_DELAY_MS));
    if (own !== run) return;
    show(RIVAL, move);
  }
}

function sceneEnd(): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (getState().scene.busy) return;
      stop();
      resolve();
    };
    const stop = subscribe(check);
    check();
  });
}

/** Em que passo a pessoa está. Igual ao total quando ela já fez todos. */
export function useLessonStep(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => step,
  );
}
