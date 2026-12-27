import { FESTIVAL_RENT_MULTIPLIER, festivalPlaces, getPlayer, getProperty, getTitle, rentFor } from '@rota/game-engine';
import { formatMoneyShort, type GameView, type Money, type PlayerId, type PropertyId } from '@rota/shared';
import { useMemo } from 'react';
import { MotifFill } from '../../components/art/Motif';
import { useAct } from '../../hooks/useAct';
import { useGame, useMe } from '../../hooks/useGame';
import { CompanyIcon } from '../board/spaceIcons';
import { PanelShell } from './PanelShell';

/** A soma que mais sai nos dois dados: basta para comparar uma empresa com um bairro. */
const USUAL_DICE = 7;

interface Place {
  id: PropertyId;
  rent: Money;
}

/** Do que cobra mais para o que cobra menos: quase sempre a escolha está no alto. */
const placesOf = (game: GameView, playerId: PlayerId): Place[] =>
  festivalPlaces(game, playerId)
    .map((id) => ({ id, rent: rentFor(game, id, USUAL_DICE) }))
    .sort((a, b) => b.rent - a.rent);

/** Quem parou na Praça Livre escolhe para onde levar a festa. Deixar passar também é uma escolha. */
export function FestivalPanel({ onPass }: { onPass: () => void }) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const places = useMemo(() => placesOf(game, me.id), [game, me.id]);
  const ownerId = game.festival && getProperty(game, game.festival).ownerId;
  const isMine = ownerId === me.id;
  const where = game.festival && getTitle(game.festival).name;

  return (
    <PanelShell title="Para onde vai a festa?" help="festa">
      <p className="text-sm leading-snug text-balance text-tinta-media">
        {!where
          ? 'O título que você escolher cobra aluguel em dobro até alguém levar a festa para outro lugar.'
          : isMine
            ? `Ela está em ${where}, que é seu. Dá para mudar ou deixar onde está.`
            : `Ela está em ${where}, de ${getPlayer(game, ownerId!).name}, e sai de lá se você a levar.`}
      </p>
      <ul className={`mt-2.5 grid max-h-[min(15rem,38dvh)] gap-2 overflow-y-auto overscroll-contain p-0.5 pb-1.5 ${places.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`} aria-label="Seus títulos">
        {places.map(({ id, rent }) => (
          <li key={id}>
            <PlaceButton id={id} rent={rent} disabled={locked} onClick={() => send({ type: 'START_FESTIVAL', propertyId: id })} />
          </li>
        ))}
      </ul>
      <button type="button" className="botao botao-papel botao-compacto mt-2" onClick={onPass}>
        {isMine ? 'Deixar onde está' : 'Agora não'}
      </button>
    </PanelShell>
  );
}

function PlaceButton({ id, rent, disabled, onClick }: Place & { disabled: boolean; onClick: () => void }) {
  const title = getTitle(id);
  const doubled = formatMoneyShort(rent * FESTIVAL_RENT_MULTIPLIER);
  return (
    <button
      type="button"
      className="botao botao-papel relative h-full w-full justify-start overflow-hidden py-1.5 pr-1 pl-7 text-left"
      data-festa={id}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="absolute inset-y-0 left-0 grid w-5 place-items-center border-r-2 border-tinta bg-tinta text-papel" aria-hidden="true">
        {title.kind === 'LAND' ? <MotifFill groupId={title.groupId} /> : <CompanyIcon id={id} className="size-3.5" />}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[0.95rem] font-extrabold text-balance">{title.name}</span>
        <span className="block text-sm font-semibold text-tinta-media">
          <s aria-hidden="true">{formatMoneyShort(rent)}</s> <span className="sr-only">, aluguel de </span>
          <b className="text-tinta">{doubled}</b>
        </span>
      </span>
    </button>
  );
}
