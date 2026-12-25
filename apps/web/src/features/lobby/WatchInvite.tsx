import { Eye } from 'lucide-react';
import { copyWatchLink } from '../../services/share';

/** Para quem está na mesa saber que há plateia, e poder chamar mais gente para ela. */
export function WatchInvite({ code, spectators }: { code: string; spectators: number }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-semibold">
      <button type="button" className="botao botao-papel botao-compacto" onClick={() => void copyWatchLink(code)}>
        <Eye className="size-4" aria-hidden="true" />
        Copiar link para assistir
      </button>
      <span data-plateia={spectators}>
        {spectators === 0 ? 'Ninguém assistindo' : spectators === 1 ? '1 pessoa assistindo' : `${spectators} pessoas assistindo`}
      </span>
    </div>
  );
}
