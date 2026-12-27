import {
  HOTEL_LEVEL,
  buildingSaleValue,
  getPropertyActions,
  getTitle,
  isBlockedByBuildings,
  levelAfterBuilding,
  mortgageValue,
  ownsGroup,
  propertiesOf,
  redeemCost,
  type Availability,
} from '@rota/game-engine';
import { formatMoney, type BoardSpace, type GameAction, type LandTitle, type Money, type PropertyId, type PublicGameState } from '@rota/shared';
import { useState } from 'react';
import { buildingLabel } from '../../components/art/Buildings';
import { MotifFill } from '../../components/art/Motif';
import { GROUP_COLORS } from '../../components/art/palette';
import { ConfirmTap } from '../../components/ConfirmTap';
import { Modal } from '../../components/Modal';
import { useAct } from '../../hooks/useAct';
import { useGame, useMe } from '../../hooks/useGame';
import { CompanyIcon } from '../board/spaceIcons';
import { TopicHelp } from '../help/TopicHelp';
import { Portfolio } from './Portfolio';

export type Task = 'all' | 'build' | 'sell' | 'mortgage' | 'redeem';

interface Offer {
  id: PropertyId;
  verb: string;
  value: Money;
  /** Quem recebe ou paga, para o sinal do valor. */
  isIncome: boolean;
  action: GameAction;
  availability: Availability;
}

/** Terreno que a mesa deixa construir, mesmo que falte dinheiro ou peça agora: aí a linha diz o motivo. */
const isBuildSite = (game: PublicGameState, playerId: string, { id, groupId }: LandTitle): boolean =>
  game.ruleset.buildRule === 'ANY_LAND' || game.openVisit === id || ownsGroup(game, playerId, groupId);

/** O que cada tarefa lista e faz. Valores e permissões vêm do mecanismo de regras. */
const TASKS: Record<Exclude<Task, 'all'>, { label: string; empty: string; list: (game: PublicGameState, myId: string) => Offer[] }> = {
  build: {
    label: 'Construir',
    empty: 'Para construir, é preciso ter todos os terrenos de uma cor. Negocie os que faltam.',
    list: (game, myId) =>
      propertiesOf(game, myId).flatMap((id): Offer[] => {
        const title = getTitle(id);
        const { level } = game.properties[id]!;
        if (title.kind !== 'LAND' || level === HOTEL_LEVEL || !isBuildSite(game, myId, title)) return [];
        return [
          {
            id,
            verb: levelAfterBuilding(game.ruleset.economy, level) === HOTEL_LEVEL ? 'Hotel' : 'Casa',
            value: title.buildCost,
            isIncome: false,
            action: { type: 'BUILD', propertyId: id },
            availability: getPropertyActions(game, myId, id).build,
          },
        ];
      }),
  },
  sell: {
    label: 'Vender',
    empty: 'Você não tem casas nem hotéis para vender ao banco.',
    list: (game, myId) =>
      propertiesOf(game, myId).flatMap((id): Offer[] => {
        const title = getTitle(id);
        const { level } = game.properties[id]!;
        if (title.kind !== 'LAND' || level === 0) return [];
        return [
          {
            id,
            verb: level === HOTEL_LEVEL ? 'Vender hotel' : 'Vender casa',
            value: buildingSaleValue(game, title),
            isIncome: true,
            action: { type: 'SELL_BUILDING', propertyId: id },
            availability: getPropertyActions(game, myId, id).sellBuilding,
          },
        ];
      }),
  },
  mortgage: {
    label: 'Hipotecar',
    empty: 'Nenhum título para hipotecar agora. O que tem construções não entra.',
    list: (game, myId) =>
      propertiesOf(game, myId)
        .filter((id) => !game.properties[id]!.mortgaged && !isBlockedByBuildings(game, id))
        .map((id) => ({
          id,
          verb: 'Hipotecar',
          value: mortgageValue(game, id),
          isIncome: true,
          action: { type: 'MORTGAGE', propertyId: id },
          availability: getPropertyActions(game, myId, id).mortgage,
        })),
  },
  redeem: {
    label: 'Resgatar',
    empty: 'Você não tem títulos hipotecados.',
    list: (game, myId) =>
      propertiesOf(game, myId)
        .filter((id) => game.properties[id]!.mortgaged)
        .map((id) => ({
          id,
          verb: 'Resgatar',
          value: redeemCost(game, id),
          isIncome: false,
          action: { type: 'REDEEM', propertyId: id },
          availability: getPropertyActions(game, myId, id).redeem,
        })),
  },
};

const TABS: [Task, string][] = [
  ['all', 'Todos'],
  ...Object.entries(TASKS).map(([task, { label }]): [Task, string] => [task as Task, label]),
];

interface ManageSheetProps {
  initialTask?: Task;
  onSelect: (space: BoardSpace) => void;
  onClose: () => void;
}

/**
 * Títulos e tudo que se faz com eles, organizado pelo que a pessoa quer fazer. O dinheiro em
 * caixa fica sempre à vista, e cada linha tem um botão só, longe do resto.
 */
export function ManageSheet({ initialTask = 'all', onSelect, onClose }: ManageSheetProps) {
  const game = useGame();
  const me = useMe()!;
  const [task, setTask] = useState<Task>(initialTask);
  return (
    <Modal
      title="Meus títulos"
      onClose={onClose}
      width="32rem"
      isTable
      header={
        <div className="sticky top-0 z-10 bg-mesa px-4 pt-3.5 pb-2.5">
          <div className="flex items-center gap-1 pr-14">
            <h2 className="text-xl leading-tight font-extrabold">Meus títulos</h2>
            <TopicHelp topic="gestao" className="-my-2" />
          </div>
          <p className="text-sm text-nevoa">
            Em caixa <span className="dinheiro text-base text-papel">{formatMoney(me.cash)}</span>
          </p>
          <div className="mt-2.5 flex gap-1" role="group" aria-label="O que fazer">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={task === id}
                onClick={() => setTask(id)}
                className={`min-h-11 flex-auto rounded-lg px-1.5 text-[0.8rem] font-bold max-[22rem]:px-0.5 max-[22rem]:text-xs sm:text-sm ${
                  task === id ? 'bg-ouro text-tinta' : 'bg-mesa-alta text-papel'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {/* A lista inteira continua ali, invisível, e segura a altura: trocar de aba não pode tirar os botões de baixo do dedo. */}
      <div className="grid items-start px-4 pt-1 pb-5">
        <div className={`[grid-area:1/1] ${task === 'all' ? '' : 'invisible'}`} inert={task !== 'all'}>
          <Portfolio
            game={game}
            playerId={me.id}
            onSelect={onSelect}
            emptyText="Você ainda não tem títulos. Pare em um terreno livre para comprar o primeiro."
          />
        </div>
        {task !== 'all' && (
          <div className="[grid-area:1/1]">
            <TaskList task={task} />
          </div>
        )}
      </div>
    </Modal>
  );
}

function TaskList({ task }: { task: Exclude<Task, 'all'> }) {
  const game = useGame();
  const me = useMe()!;
  const { locked, send } = useAct();
  const { list, empty } = TASKS[task];
  const offers = list(game, me.id);
  if (offers.length === 0) return <p className="py-2 text-nevoa">{empty}</p>;
  return (
    <ul className="space-y-2">
      {offers.map(({ id, verb, value, isIncome, action, availability }) => {
        const title = getTitle(id);
        const { level } = game.properties[id]!;
        const content = (
          <>
            <span>
              {verb}
              <span className="sr-only"> em {title.name}</span>
            </span>
            <span className="dinheiro text-sm opacity-90">
              {isIncome ? '+ ' : '− '}
              {formatMoney(value)}
            </span>
          </>
        );
        const className = `botao min-h-12 w-34 shrink-0 flex-col gap-0 px-2 ${isIncome ? 'botao-papel' : 'botao-esmeralda'}`;
        const disabled = locked || !availability.allowed;
        return (
          <li key={id} className="sobre-papel flex flex-wrap items-center gap-x-3 rounded-lg bg-papel pt-2 pr-2.5 pb-1 pl-3 text-tinta">
            {title.kind === 'LAND' ? (
              <span className="relative h-11 w-4 shrink-0 overflow-hidden rounded-sm" style={{ background: GROUP_COLORS[title.groupId] }}>
                <MotifFill groupId={title.groupId} />
              </span>
            ) : (
              <CompanyIcon id={id} className="size-5 shrink-0" />
            )}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-bold">{title.name}</span>
              <span className="block text-xs text-tinta-media">{title.kind === 'LAND' ? buildingLabel(level) : title.sector}</span>
            </span>
            {isIncome ? (
              <ConfirmTap className={className} disabled={disabled} onConfirm={() => send(action)}>
                {content}
              </ConfirmTap>
            ) : (
              <button type="button" className={className} data-acao={action.type} disabled={disabled} onClick={() => send(action)}>
                {content}
              </button>
            )}
            {/* Na largura toda, para caber inteiro no celular. O lugar existe mesmo vazio: em uma sequência de casas, os botões não podem andar sob o dedo. Na tela mais estreita são duas linhas. */}
            <span className="mt-0.5 min-h-4 basis-full max-[22rem]:min-h-8 text-xs leading-tight text-tinta-media">{availability.reason}</span>
          </li>
        );
      })}
    </ul>
  );
}
