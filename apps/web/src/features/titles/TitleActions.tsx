import {
  buildingSaleValue,
  buildingsWorth,
  canLiquidateGroup,
  getPropertyActions,
  getTitle,
  landsOfGroup,
  mortgageValue,
  redeemCost,
  type Availability,
} from '@rota/game-engine';
import { formatMoney, type GameAction, type PropertyId } from '@rota/shared';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { useClient } from '../../services/store';

interface Option {
  label: string;
  value: string;
  action: GameAction;
  availability: Availability;
  tone: string;
}

/** Gestão de um título próprio. As ações e os motivos de recusa vêm do mecanismo de regras. */
export function TitleActions({ propertyId }: { propertyId: PropertyId }) {
  const game = useGame();
  const myId = useMyId();
  const busy = useClient((state) => state.scene.busy);
  const { pending, run } = useAsync();

  const title = getTitle(propertyId);
  const property = game.properties[propertyId]!;
  const actions = getPropertyActions(game, myId, propertyId);
  const options: Option[] = [];

  if (title.kind === 'LAND') {
    const buildsHotel = property.level === 4;
    if (property.level < 5) {
      options.push({
        label: buildsHotel ? 'Construir hotel' : 'Construir casa',
        value: formatMoney(title.buildCost),
        action: { type: 'BUILD', propertyId },
        availability: actions.build,
        tone: 'botao-esmeralda',
      });
    }
    if (property.level > 0) {
      const groupValue = landsOfGroup(title.groupId).reduce((sum, land) => sum + buildingsWorth(game, land), 0);
      options.push({
        label: property.level === 5 ? 'Vender hotel' : 'Vender casa',
        value: `recebe ${formatMoney(buildingSaleValue(game, title))}`,
        action: { type: 'SELL_BUILDING', propertyId },
        availability: actions.sellBuilding,
        tone: 'botao-papel',
      });
      options.push({
        label: 'Vender tudo do grupo',
        value: `recebe ${formatMoney(groupValue)}`,
        action: { type: 'LIQUIDATE_GROUP', groupId: title.groupId },
        availability: canLiquidateGroup(game, myId, title.groupId),
        tone: 'botao-papel',
      });
    }
  }
  if (property.mortgaged) {
    options.push({
      label: 'Resgatar hipoteca',
      value: formatMoney(redeemCost(game, propertyId)),
      action: { type: 'REDEEM', propertyId },
      availability: actions.redeem,
      tone: 'botao-ouro',
    });
  } else {
    options.push({
      label: 'Hipotecar',
      value: `recebe ${formatMoney(mortgageValue(game, propertyId))}`,
      action: { type: 'MORTGAGE', propertyId },
      availability: actions.mortgage,
      tone: 'botao-papel',
    });
  }

  const reasons = [...new Set(options.flatMap(({ availability }) => availability.reason ?? []))];
  return (
    <div className="border-t-2 border-papel-sombra px-5 py-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map(({ label, value, action, availability, tone }) => (
          <button
            key={label}
            type="button"
            className={`botao ${tone} flex-col gap-0`}
            disabled={!availability.allowed || pending || busy}
            onClick={() => run(() => act(action))}
          >
            <span>{label}</span>
            <span className="dinheiro text-sm font-semibold opacity-85">{value}</span>
          </button>
        ))}
      </div>
      {reasons.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm leading-snug text-tinta-media">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
