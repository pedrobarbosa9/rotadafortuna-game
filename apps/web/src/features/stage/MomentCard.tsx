import { formatMoney, type GameEvent } from '@rota/shared';
import { ArrowRight } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { momentAt, type Moment } from './moment';

/** O que mexe com quem lê não some porque um bot jogou logo em seguida. */
const MINE_MS = 5_000;
/** Até onde procurar no histórico. Um turno inteiro tem bem menos linhas do que isto. */
const LOOKBACK = 25;

const TONES = { good: 'text-esmeralda', bad: 'text-coral', neutral: 'text-tinta' };
const SIGNS = { good: '+ ', bad: '− ', neutral: '' };

/** O acontecimento a mostrar: o último da mesa ou, por alguns segundos, o último que mexeu com esta pessoa. */
function useMoment(): Moment | null {
  const game = useGame();
  const myId = useMyId();
  const history = useClient((state) => state.history);
  const [held, setHeld] = useState<{ event: GameEvent; isOver: boolean } | null>(null);
  const recent = useMemo(() => history.slice(-LOOKBACK).reverse(), [history]);
  const latest = recent.find((event) => momentAt(history, event, game, myId) !== null) ?? null;
  const isMine = latest !== null && momentAt(history, latest, game, myId)!.isMine;
  // Ajustado durante o desenho, e não em um efeito: o cartão anterior não pisca antes do novo.
  if (latest && isMine && held?.event !== latest) setHeld({ event: latest, isOver: false });
  useEffect(() => {
    if (!held || held.isOver) return;
    const timer = setTimeout(() => setHeld({ ...held, isOver: true }), MINE_MS);
    return () => clearTimeout(timer);
  }, [held]);
  const shown = held && !held.isOver ? held.event : latest;
  return shown && momentAt(history, shown, game, myId);
}

/** O resultado da última jogada, com o valor em destaque. O resto da conversa está no histórico. */
export function MomentCard() {
  const { players, phase } = useGame();
  const moment = useMoment();
  // No leilão, o painel já conta cada lance, e com pressa.
  if (!moment || phase === 'AUCTION') return null;
  const { seq, actors, title, amount, tone, detail, sides } = moment;
  const pawns = actors.flatMap((id) => players[id] ?? []);
  return (
    <section
      key={seq}
      aria-label="Último acontecimento"
      data-acontecimento={seq}
      className="so-com-espaco aparecer sobre-papel w-fit max-w-[96%] rounded-lg bg-papel px-2.5 py-1 text-center text-tinta mesa:max-w-md mesa:px-5 mesa:py-2.5"
    >
      <p className="flex items-center justify-center gap-1.5 text-[0.8rem] leading-tight font-bold mesa:gap-2.5 mesa:text-base">
        {pawns.length > 0 && (
          <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
            {pawns.map((player, index) => (
              <Fragment key={player.id}>
                {index > 0 && sides.length === 0 && <ArrowRight className="size-3 mesa:size-4" />}
                <PawnIcon pawn={player.pawn} color={player.color} className="size-5 mesa:size-7" />
              </Fragment>
            ))}
          </span>
        )}
        <span className="min-w-0 text-balance">{title}</span>
      </p>
      {(amount !== null || detail) && (
        <p className="flex flex-wrap items-baseline justify-center gap-x-2 leading-tight mesa:gap-x-3">
          {amount !== null && (
            <span className={`dinheiro text-base mesa:text-2xl ${TONES[tone]}`}>
              {SIGNS[tone]}
              {formatMoney(amount)}
            </span>
          )}
          {detail && <span className="line-clamp-2 text-xs text-tinta-media mesa:line-clamp-3 mesa:text-sm">{detail}</span>}
        </p>
      )}
      {sides.map(({ playerId, text }) => (
        <p key={playerId} className="mt-0.5 text-xs leading-snug font-semibold mesa:text-sm">
          {text}
        </p>
      ))}
    </section>
  );
}
