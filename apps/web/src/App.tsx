import { useEffect } from 'react';
import { ConnectionBanner } from './components/ConnectionBanner';
import { Toasts } from './components/Toasts';
import { MotifDefs } from './components/art/Motif';
import { useRoute } from './hooks/useRoute';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';
import { detachRoom } from './services/client';

export function App() {
  const route = useRoute();
  const isHome = route.page === 'home';

  // Voltar ao início não é abandonar: o lugar na mesa continua guardado.
  useEffect(() => {
    if (isHome) detachRoom();
  }, [isHome]);

  return (
    <>
      <MotifDefs />
      {isHome ? <HomePage /> : <RoomPage key={route.code} code={route.code} />}
      <Toasts />
      <ConnectionBanner />
    </>
  );
}
