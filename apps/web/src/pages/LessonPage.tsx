import { useEffect } from 'react';
import { startLesson, stopLesson } from '../features/lesson/lesson';
import { useClient } from '../services/store';
import { TablePage } from './TablePage';

/** Uma partida curta contra um bot, só neste navegador, para quem quer aprender fazendo. */
export function LessonPage() {
  const isReady = useClient((state) => state.local?.kind === 'lesson' && state.game !== null);
  useEffect(() => {
    startLesson();
    return stopLesson;
  }, []);
  return isReady ? <TablePage /> : null;
}
