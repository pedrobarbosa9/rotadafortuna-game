import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useTopLayer } from '../hooks/useTopLayer';
import { dismissToast, useClient } from '../services/store';

const ICONS = { info: Info, success: CircleCheck, error: CircleAlert };
const ACCENTS = { info: 'text-cobalto', success: 'text-esmeralda', error: 'text-coral' };

export function Toasts() {
  const toasts = useClient((state) => state.toasts);
  // Sem isto, o motivo de uma recusa ficaria escondido atrás da janela em que a pessoa clicou.
  const ref = useTopLayer<HTMLDivElement>(toasts);
  return (
    <div
      ref={ref}
      popover="manual"
      className="pointer-events-none fixed inset-x-0 top-3 bottom-auto z-50 m-0 flex w-full max-w-none flex-col items-center gap-2 overflow-visible border-0 bg-transparent px-3 py-0 mesa:inset-x-auto mesa:top-auto mesa:bottom-3 mesa:left-0 mesa:w-72 mesa:items-stretch"
      role="status"
      aria-live="polite"
    >
      {toasts.map(({ id, tone, text }) => {
        const Icon = ICONS[tone];
        return (
          <div
            key={id}
            className="aparecer sobre-papel pointer-events-auto flex max-w-md items-center gap-3 rounded-lg border-2 border-tinta bg-papel py-2 pr-2 pl-3 text-tinta"
          >
            <Icon className={`size-5 shrink-0 ${ACCENTS[tone]}`} aria-hidden="true" />
            <p className="text-sm leading-snug font-semibold">{text}</p>
            <button type="button" onClick={() => dismissToast(id)} aria-label="Dispensar aviso" className="p-1">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
