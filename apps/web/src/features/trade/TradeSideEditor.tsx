import { getCard, getTitle, isBlockedByBuildings, propertiesOf } from '@rota/game-engine';
import { formatMoney, type PlayerId, type PublicGameState, type TradeSide } from '@rota/shared';
import { KeyRound } from 'lucide-react';
import { MotifFill } from '../../components/art/Motif';
import { GROUP_COLORS } from '../../components/art/palette';

interface TradeSideEditorProps {
  game: PublicGameState;
  ownerId: PlayerId;
  heading: string;
  side: TradeSide;
  onChange: (side: TradeSide) => void;
}

/** Somas rápidas, para montar a oferta sem abrir o teclado. */
const QUICK_AMOUNTS = [10_000, 50_000, 100_000];

const toggle = (list: string[], id: string): string[] =>
  list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

/** Um lado da mesa de negociação: dinheiro, títulos e cartas de um jogador. */
export function TradeSideEditor({ game, ownerId, heading, side, onChange }: TradeSideEditorProps) {
  const owner = game.players[ownerId]!;
  // O que não pode ser negociado agora vai para o fim da lista.
  const ids = propertiesOf(game, ownerId).sort(
    (a, b) => Number(isBlockedByBuildings(game, a)) - Number(isBlockedByBuildings(game, b)),
  );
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
          const blocked = isBlockedByBuildings(game, id);
          const { mortgaged } = game.properties[id]!;
          return (
            <li key={id}>
              <label
                className={`flex min-h-10 items-center gap-2.5 rounded-md border-2 px-2 leading-tight toque:min-h-12 font-semibold ${
                  side.propertyIds.includes(id) ? 'border-tinta bg-ouro/35' : 'border-papel-sombra'
                } ${blocked ? 'opacity-55' : 'cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-cobalto toque:size-5"
                  checked={side.propertyIds.includes(id)}
                  disabled={blocked}
                  onChange={() => onChange({ ...side, propertyIds: toggle(side.propertyIds, id) })}
                />
                {title.kind === 'LAND' && (
                  <span className="relative h-6 w-4 shrink-0 overflow-hidden" style={{ background: GROUP_COLORS[title.groupId] }}>
                    <MotifFill groupId={title.groupId} />
                  </span>
                )}
                <span className="flex-1">
                  {title.name}
                  {mortgaged && <span className="block text-xs text-coral">Hipotecado</span>}
                  {blocked && <span className="block text-xs">Grupo com construções</span>}
                </span>
                <span className="dinheiro text-sm text-tinta-media">{formatMoney(title.price)}</span>
              </label>
            </li>
          );
        })}
        {owner.heldCards.map((id) => (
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
              Carta {getCard(id).name}
            </label>
          </li>
        ))}
        {ids.length + owner.heldCards.length === 0 && (
          <li className="text-sm text-tinta-media">Sem títulos nem cartas. Só dinheiro.</li>
        )}
      </ul>
    </fieldset>
  );
}
