import { Lightbulb } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useGame } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { hintText, takeHint, turnHintsOff, type HintId } from './hints';

/** Em tela baixa, a dica empurraria o painel por cima dos saldos dos jogadores. Lá fica só o "?" do painel. */
const ROOMY = '(min-height: 38rem)';

/** Dicas já mostradas nesta página. O React pode montar o painel duas vezes na mesma decisão. */
const showing = new Set<HintId>();

/**
 * Explicação de primeira vez, dentro do painel e depois dos botões: não cobre nada, não recebe o foco e não
 * precisa ser fechada para jogar. Some sozinha quando a decisão passa.
 */
export function HintCard({ id }: { id: HintId }) {
  const { ruleset } = useGame();
  // A lição já explica cada passo, e não gasta as dicas da primeira partida de verdade.
  const isLesson = useClient((state) => state.local?.kind === 'lesson');
  const [isOpen, setIsOpen] = useState(() => {
    if (isLesson) return false;
    if (!showing.has(id) && matchMedia(ROOMY).matches && takeHint(id)) showing.add(id);
    return showing.has(id);
  });
  useEffect(
    () => () => {
      // Depois do desmonte de verdade; o teste duplo do React em desenvolvimento monta de novo em seguida.
      setTimeout(() => showing.delete(id));
    },
    [id],
  );
  if (!isOpen) return null;
  return (
    <div
      role="note"
      aria-label="Dica"
      data-dica={id}
      className="sobre-papel mt-3 [@media(max-height:37.99rem)]:hidden rounded-lg border-2 border-dashed border-tinta-media bg-papel px-3 py-2 text-left text-sm leading-snug text-tinta"
    >
      <p className="flex gap-2">
        <Lightbulb className="mt-px size-4 shrink-0" aria-hidden="true" />
        {hintText(id, ruleset)}
      </p>
      <div className="mt-1 flex flex-wrap justify-end gap-x-4 font-bold">
        <button
          type="button"
          className="min-h-8 underline toque:min-h-11"
          onClick={() => {
            turnHintsOff();
            setIsOpen(false);
          }}
        >
          Não mostrar dicas
        </button>
        <button type="button" className="min-h-8 underline toque:min-h-11" onClick={() => setIsOpen(false)}>
          Entendi
        </button>
      </div>
    </div>
  );
}
