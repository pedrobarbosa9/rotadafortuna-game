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
      <legend className="text-lg font-extrabold">{heading}</legend>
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
      <ul className="rolagem mt-3 max-h-60 space-y-1 overflow-y-auto pr-1">
        {ids.map((id) => {
          const title = getTitle(id);
          const blocked = isBlockedByBuildings(game, id);
          const { mortgaged } = game.properties[id]!;
          return (
            <li key={id}>
              <label
                className={`flex min-h-10 items-center gap-2.5 rounded-md border-2 px-2 leading-tight font-semibold ${
                  side.propertyIds.includes(id) ? 'border-tinta bg-ouro/35' : 'border-papel-sombra'
                } ${blocked ? 'opacity-55' : 'cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-cobalto"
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
              className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md border-2 px-2 font-semibold ${
                side.cardIds.includes(id) ? 'border-tinta bg-ouro/35' : 'border-papel-sombra'
              }`}
            >
              <input
                type="checkbox"
                className="size-4 accent-cobalto"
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
