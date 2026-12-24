import { useEffect } from 'react';
import { ConnectionBanner } from './components/ConnectionBanner';
import { Toasts } from './components/Toasts';
import { MotifDefs } from './components/art/Motif';
import { useRoute, type Route } from './hooks/useRoute';
import { HomePage } from './pages/HomePage';
import { LessonPage } from './pages/LessonPage';
import { ReplayPage } from './pages/ReplayPage';
import { RoomPage } from './pages/RoomPage';
import { WatchPage } from './pages/WatchPage';
import { closeLocalTable, detachRoom } from './services/client';

export function App() {
  const route = useRoute();
  const { page } = route;

  useEffect(() => {
    // Voltar ao início não é abandonar: o lugar na mesa continua guardado.
    if (page === 'home' || page === 'lesson') detachRoom();
    if (page !== 'replay' && page !== 'lesson') closeLocalTable();
  }, [page]);

  return (
    <>
      <MotifDefs />
      <Page route={route} />
      <Toasts />
      <ConnectionBanner />
    </>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case 'home':
      return <HomePage />;
    case 'room':
      return <RoomPage key={route.code} code={route.code} />;
    case 'watch':
      return <WatchPage key={route.code} code={route.code} />;
    case 'replay':
      return <ReplayPage />;
    case 'lesson':
      return <LessonPage />;
  }
}
