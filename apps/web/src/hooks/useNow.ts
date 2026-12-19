import { useEffect, useState } from 'react';
import { useClient } from '../services/store';

/** Hora do servidor, atualizada em intervalos. Para relógios e prazos na tela. */
export function useServerNow(intervalMs = 250): number {
  const offset = useClient((state) => state.clockOffset);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now + offset;
}
