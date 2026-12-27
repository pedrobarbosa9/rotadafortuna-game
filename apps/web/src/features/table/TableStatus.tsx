import { Copy, Eye, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useGame } from '../../hooks/useGame';
import { useResetOnEnd } from '../../hooks/useResetOnEnd';
import { navigate } from '../../hooks/useRoute';
import { copyInvite, copyWatchLink } from '../../services/share';
import { useClient } from '../../services/store';
import { MuteButton } from '../preferences/MuteButton';
import { BankStock, Standing } from './Standing';
import { TableMenu, audienceText, useWayOut } from './TableMenu';

/** Peças que restam quando elas já pesam na decisão de construir: um grupo grande em obras gasta umas dez casas. */
const FEW_HOUSES = 12;
const FEW_HOTELS = 3;

const ICON_BUTTON = 'grid size-9 place-items-center rounded-lg hover:bg-mesa-alta hover:text-papel toque:size-11';

/** O alto da coluna, no computador: onde se está, o som e o menu. O resto só aparece quando muda alguma decisão. */
export function TableStatus() {
  const { bank } = useGame();
  const [isOpen, setIsOpen] = useState(false);
  useResetOnEnd(() => setIsOpen(false));
  const isScarce = bank.houses <= FEW_HOUSES || bank.hotels <= FEW_HOTELS;
  return (
    <div className="space-y-2.5 text-nevoa">
      <div className="flex items-center justify-between gap-2">
        <Place />
        <span className="flex items-center gap-1">
          <MuteButton className={ICON_BUTTON} />
          <button type="button" className={ICON_BUTTON} aria-label="Menu" title="Menu" onClick={() => setIsOpen(true)}>
            <Menu className="size-5" aria-hidden="true" />
          </button>
        </span>
      </div>
      <Audience />
      <Standing />
      {isScarce && <BankStock className="rounded-lg bg-mesa-alta px-3 py-2" />}
      {isOpen && <TableMenu onClose={() => setIsOpen(false)} closesOnPropose />}
    </div>
  );
}

const PLACE = 'flex items-center gap-1.5 rounded text-[0.95rem] font-bold whitespace-nowrap text-papel toque:min-h-11 hover:text-ouro';

/** O código da sala ou, na lição e no replay, a saída. */
function Place() {
  const code = useClient((state) => state.room?.code ?? '');
  const isLocal = useClient((state) => state.local !== null);
  const isWatching = useClient((state) => state.watching !== null);
  const wayOut = useWayOut();
  if (isLocal) {
    return (
      <button type="button" className={PLACE} onClick={() => navigate(wayOut!.to)}>
        <X className="size-4" aria-hidden="true" />
        {wayOut!.label}
      </button>
    );
  }
  return (
    <button
      type="button"
      className={PLACE}
      onClick={() => void (isWatching ? copyWatchLink(code) : copyInvite(code))}
      aria-label={`Sala ${code}. Copiar link${isWatching ? ' para assistir' : ''}`}
    >
      Sala {code}
      <Copy className="size-4 opacity-70" aria-hidden="true" />
    </button>
  );
}

/** Só quando há alguém: a mesa precisa saber que está sendo vista. */
function Audience() {
  const count = useClient((state) => (state.local ? 0 : (state.room?.spectators ?? 0)));
  if (count === 0) return null;
  return (
    <p className="flex items-center gap-1.5 text-sm font-semibold">
      <Eye className="size-4" aria-hidden="true" />
      {audienceText(count)}
    </p>
  );
}
