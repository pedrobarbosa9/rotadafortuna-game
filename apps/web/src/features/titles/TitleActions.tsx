import {
  HOTEL_LEVEL,
  buildingSaleValue,
  buildingsWorth,
  canLiquidateGroup,
  getPropertyActions,
  getTitle,
  landsOfGroup,
  levelAfterBuilding,
  mortgageValue,
  redeemCost,
  type Availability,
} from '@rota/game-engine';
import { formatMoney, type GameAction, type PropertyId } from '@rota/shared';
import { Tag } from 'lucide-react';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAct } from '../../hooks/useAct';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';

interface Option {
  label: string;
  value: string;
  action: GameAction;
  availability: Availability;
  tone: string;
  /** Desfazer custa dinheiro: pede confirmação. */
  isCostly?: boolean;
  isSale?: boolean;
}

/** Gestão de um título próprio. As ações e os motivos de recusa vêm do mecanismo de regras. */
export function TitleActions({ propertyId }: { propertyId: PropertyId }) {
  const game = useGame();
  const myId = useMyId();
  const { locked, send } = useAct();
  // Na lição só vale o passo do roteiro.
  const isLocal = useClient((state) => state.local !== null);

  const title = getTitle(propertyId);
  const property = game.properties[propertyId]!;
  const actions = getPropertyActions(game, myId, propertyId);
  const options: Option[] = [];

  if (title.kind === 'LAND' && property.level < HOTEL_LEVEL) {
    options.push({
      label: levelAfterBuilding(game.ruleset.economy, property.level) === HOTEL_LEVEL ? 'Construir hotel' : 'Construir casa',
      value: formatMoney(title.buildCost),
      action: { type: 'BUILD', propertyId },
      availability: actions.build,
      tone: 'botao-esmeralda',
    });
  }
  if (title.kind === 'LAND' && property.level > 0) {
    options.push({
      label: property.level === HOTEL_LEVEL ? 'Vender hotel' : 'Vender casa',
      value: `recebe ${formatMoney(buildingSaleValue(game, title))}`,
      action: { type: 'SELL_BUILDING', propertyId },
      availability: actions.sellBuilding,
      tone: 'botao-papel',
      isCostly: true,
      isSale: true,
    });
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
      isCostly: true,
    });
  }
  if (title.kind === 'LAND' && property.level > 0) {
    // Onde se constrói sem o grupo, os outros terrenos da cor podem ser de outra pessoa.
    const mine = landsOfGroup(title.groupId).filter(({ id }) => game.properties[id]!.ownerId === myId);
    const groupValue = mine.reduce((sum, land) => sum + buildingsWorth(game, land), 0);
    options.push({
      label: 'Vender tudo do grupo',
      value: `recebe ${formatMoney(groupValue)}`,
      action: { type: 'LIQUIDATE_GROUP', groupId: title.groupId },
      availability: canLiquidateGroup(game, myId, title.groupId),
      tone: 'botao-papel',
      isCostly: true,
      isSale: true,
    });
  }

  const { putUpForSale, takeOffSale } = actions;
  const canSign = !isLocal && (putUpForSale.allowed || takeOffSale.allowed);
  const reasons = [...new Set(options.flatMap(({ availability }) => availability.reason ?? []))];
  return (
    // Presas ao rodapé: a escritura rola por trás e as ações continuam ao alcance.
    <div className="sticky bottom-0 border-t-2 border-papel-sombra bg-papel px-5 py-3 baixa:static mesa:py-4">
      {/* Vendas só na segunda coluna, e construir só na primeira. Ao construir, a janela cresce e os botões
          sobem ou descem: assim nenhuma venda vai parar debaixo de quem ainda está clicando em construir. */}
      <div className="grid grid-cols-2 gap-3">
        {options.map(({ label, value, action, availability, tone, isCostly, isSale }) => {
          const className = `botao ${tone} flex-col gap-0 px-2 ${isSale ? 'col-start-2' : ''}`;
          const disabled = !availability.allowed || locked;
          const content = (
            <>
              <span>{label}</span>
              <span className="dinheiro text-sm font-semibold opacity-85">{value}</span>
            </>
          );
          return isCostly ? (
            <ConfirmTap key={label} className={className} disabled={disabled} onConfirm={() => send(action)}>
              {content}
            </ConfirmTap>
          ) : (
            <button key={label} type="button" className={className} data-acao={action.type} disabled={disabled} onClick={() => send(action)}>
              {content}
            </button>
          );
        })}
      </div>
      {reasons.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs leading-snug text-tinta-media mesa:text-sm">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {/* Depois dos motivos: eles falam do que só vale na própria vez, e a placa vale a qualquer hora. */}
      {canSign && (
        <button
          type="button"
          className="botao botao-papel botao-compacto mt-3 w-full"
          data-acao="SET_FOR_SALE"
          disabled={locked}
          onClick={() => send({ type: 'SET_FOR_SALE', propertyId, isOn: putUpForSale.allowed })}
        >
          <Tag className="size-4" aria-hidden="true" />
          {putUpForSale.allowed ? 'Pôr a placa "Vende-se"' : 'Tirar a placa "Vende-se"'}
        </button>
      )}
    </div>
  );
}
