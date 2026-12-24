import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { noticesProblem, turnNoticesOn } from '../../services/notices';
import { usePreferences } from '../../services/preferences';
import { toast } from '../../services/store';

/**
 * Oferecido no fim da partida, quando já se sabe o que é esperar a vez. Só um botão: o navegador pergunta depois do
 * clique, e quem não clica não é perguntado.
 */
export function NoticesOffer() {
  const { notices } = usePreferences();
  const { pending, run } = useAsync();
  const [canOffer, setCanOffer] = useState(false);
  useEffect(() => {
    let active = true;
    noticesProblem()
      .then((problem) => active && setCanOffer(problem === null))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  if (notices || !canOffer) return null;
  return (
    <div className="mx-auto mt-6 flex max-w-xl flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl bg-mesa/60 px-4 py-3 text-sm">
      <span>Na próxima, dá para deixar o jogo fora da tela e ser avisado.</span>
      <button
        type="button"
        className="botao botao-papel botao-compacto"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const problem = await turnNoticesOn();
            toast(problem ?? 'Pronto: você será avisado quando for a sua vez.', problem ? 'error' : 'success');
          })
        }
      >
        <BellRing className="size-4" aria-hidden="true" />
        Avisar quando for minha vez
      </button>
    </div>
  );
}
