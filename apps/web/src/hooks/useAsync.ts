import { useCallback, useState } from 'react';
import { report } from '../services/client';

/** Executa uma tarefa mostrando carregamento e impedindo cliques repetidos enquanto ela corre. */
export function useAsync(): { pending: boolean; run: (task: () => Promise<unknown>) => void } {
  const [pending, setPending] = useState(false);
  const run = useCallback((task: () => Promise<unknown>) => {
    setPending(true);
    task()
      .catch(report)
      .finally(() => setPending(false));
  }, []);
  return { pending, run };
}
