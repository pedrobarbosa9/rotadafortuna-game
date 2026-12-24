import { useState } from 'react';
import { resetHints } from './hints';

/** O que já foi visto só volta a pedido. */
export function HintSettings() {
  const [isDone, setIsDone] = useState(false);
  return (
    <p className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t-2 border-tinta pt-4">
      <span className="text-tinta-media">Na primeira vez em cada situação, uma dica curta aparece ao lado dos botões.</span>
      <button
        type="button"
        className="botao botao-papel botao-compacto"
        disabled={isDone}
        onClick={() => {
          resetHints();
          setIsDone(true);
        }}
      >
        {isDone ? 'As dicas vão voltar' : 'Mostrar as dicas de novo'}
      </button>
    </p>
  );
}
