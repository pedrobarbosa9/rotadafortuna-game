import { buildsAsGroup, getCard, getTitle, isBlockedByBuildings, isForSale, propertiesOf } from '@rota/game-engine';
import { formatMoney, type PlayerId, type PropertyId, type PublicGameState, type TradeSide } from '@rota/shared';
import { KeyRound, Layers } from 'lucide-react';
import { MotifFill } from '../../components/art/Motif';
import { GROUP_COLORS } from '../../components/art/palette';
import { CompanyIcon } from '../board/spaceIcons';
import { interestOf, interestText } from './interest';

interface TradeSideEditorProps {
  game: PublicGameState;
  ownerId: PlayerId;
  /** Quem ficaria com o que está neste lado, e os títulos que entrega em troca. */
  receiver: { id: PlayerId; name: string; isMe: boolean; gives: PropertyId[] };
  heading: string;
  side: TradeSide;
  onChange: (side: TradeSide) => void;
}

/** Somas rápidas, para montar a oferta sem abrir o teclado. */
const QUICK_AMOUNTS = [10_000, 50_000, 100_000];

const toggle = (list: string[], id: string): string[] =>
  list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

/** Um lado da mesa de negociação: dinheiro, títulos e cartas de um jogador. */
export function TradeSideEditor({ game, ownerId, receiver, heading, side, onChange }: TradeSideEditorProps) {
  const owner = game.players[ownerId]!;
  // O que foi marcado e mudou de mãos nesse meio tempo continua à vista: tirá-lo sozinho mudaria o negócio sem a pessoa
  // perceber, e escondê-lo deixaria a proposta recusada sem ter o que desmarcar.
  const goneIds = side.propertyIds.filter((id) => game.properties[id]!.ownerId !== ownerId);
  const goneCards = side.cardIds.filter((id) => !owner.heldCards.includes(id));
  // Primeiro o que está com a placa, depois o que interessa a quem recebe. O que não pode ser negociado agora fica no fim.
  const rank = (id: string): number => {
    if (isBlockedByBuildings(game, id)) return 4;
    if (isForSale(game, id)) return 0;
    const interest = interestOf(game, id, receiver.id, receiver.gives);
    return interest ? (interest.closes ? 1 : 2) : 3;
  };
  const ids = [...goneIds, ...propertiesOf(game, ownerId).sort((a, b) => rank(a) - rank(b))];
  const cards = [...goneCards, ...owner.heldCards];
  const inputId = `dinheiro-${ownerId}`;
  return (
    <fieldset className="min-w-0">
      {/* Em tela estreita o seletor de lado já diz de quem é; o título fica para leitores de tela. */}
      <legend className="sr-only text-lg font-extrabold sm:not-sr-only">{heading}</legend>
      <label htmlFor={inputId} className="mt-2 block text-sm text-tinta-media">
        Dinheiro, em mil (até {formatMoney(owner.cash)})
      </label>
      <input
        id={inputId}
        type="number"
        inputMode="numeric"
        min={0}
        max={Math.floor(owner.cash / 1_000)}
        value={side.cash === 0 ? '' : side.cash / 1_000}
        placeholder="0"
        onChange={(event) => {
          const thousands = Math.max(0, Math.round(Number(event.target.value)) || 0);
          onChange({ ...side, cash: thousands * 1_000 });
        }}
        className="campo mt-1"
      />
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {QUICK_AMOUNTS.map((amount) => (
          <button
            key={amount}
            type="button"
            className="botao botao-papel botao-compacto px-1"
            disabled={side.cash + amount > owner.cash}
            onClick={() => onChange({ ...side, cash: side.cash + amount })}
            aria-label={`Somar ${formatMoney(amount)}`}
          >
            +{amount / 1_000} mil
          </button>
        ))}
        <button
          type="button"
          className="botao botao-papel botao-compacto px-1"
          disabled={side.cash === 0}
          onClick={() => onChange({ ...side, cash: 0 })}
          aria-label="Zerar o dinheiro"
        >
          Zerar
        </button>
      </div>
      {/* Em tela estreita rola a janela inteira: uma lista rolando dentro de outra prende o dedo. */}
      <ul className="rolagem mt-3 space-y-1 sm:max-h-60 sm:overflow-y-auto sm:pr-1">
        {ids.map((id) => {
          const title = getTitle(id);
          const isGone = goneIds.includes(id);
          const blocked = !isGone && isBlockedByBuildings(game, id);
          const isChosen = side.propertyIds.includes(id);
          const { mortgaged } = game.properties[id]!;
          const interest = isGone || blocked ? null : interestOf(game, id, receiver.id, receiver.gives);
          return (
            <li key={id}>
              <label
                className={`flex min-h-10 items-center gap-2.5 rounded-md border-2 px-2 leading-tight toque:min-h-12 font-semibold ${
                  isChosen ? 'border-tinta bg-ouro/35' : 'border-papel-sombra'
                } ${blocked && !isChosen ? 'opacity-55' : 'cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-cobalto toque:size-5"
                  checked={isChosen}
                  // Marcado antes de as construções aparecerem, ainda precisa poder ser desmarcado.
                  disabled={blocked && !isChosen}
                  onChange={() => onChange({ ...side, propertyIds: toggle(side.propertyIds, id) })}
                />
                {title.kind === 'LAND' ? (
                  <span className="relative h-6 w-4 shrink-0 overflow-hidden" style={{ background: GROUP_COLORS[title.groupId] }}>
                    <MotifFill groupId={title.groupId} />
                  </span>
                ) : (
                  <CompanyIcon id={id} className="size-4 shrink-0" />
                )}
                <span className="flex-1">
                  {title.name}
                  {isGone && <span className="block text-xs text-coral-fundo">Não está mais com {owner.name}</span>}
                  {isForSale(game, id) && !isGone && <span className="block text-xs">Vende-se</span>}
                  {interest && (
                    <span className={`flex items-center gap-1 text-xs ${interest.closes ? '' : 'font-normal text-tinta-media'}`}>
                      {interest.closes && <Layers className="size-3 shrink-0" aria-hidden="true" />}
                      {interestText(interest, receiver)}
                    </span>
                  )}
                  {mortgaged && !isGone && <span className="block text-xs text-coral-fundo">Hipotecado</span>}
                  {blocked && <span className="block text-xs">{buildsAsGroup(game) ? 'Grupo com construções' : 'Com construções'}</span>}
                </span>
                <span className="dinheiro text-sm text-tinta-media">{formatMoney(title.price)}</span>
              </label>
            </li>
          );
        })}
        {cards.map((id) => (
          <li key={id}>
            <label
              className={`flex min-h-10 cursor-pointer items-center toque:min-h-12 gap-2.5 rounded-md border-2 px-2 font-semibold ${
                side.cardIds.includes(id) ? 'border-tinta bg-ouro/35' : 'border-papel-sombra'
              }`}
            >
              <input
                type="checkbox"
                className="size-4 accent-cobalto toque:size-5"
                checked={side.cardIds.includes(id)}
                onChange={() => onChange({ ...side, cardIds: toggle(side.cardIds, id) })}
              />
              <KeyRound className="size-4" aria-hidden="true" />
              <span>
                Carta {getCard(id).name}
                {goneCards.includes(id) && <span className="block text-xs text-coral-fundo">Não está mais com {owner.name}</span>}
              </span>
            </label>
          </li>
        ))}
        {ids.length + cards.length === 0 && (
          <li className="text-sm text-tinta-media">Sem títulos nem cartas. Só dinheiro.</li>
        )}
      </ul>
    </fieldset>
  );
}
