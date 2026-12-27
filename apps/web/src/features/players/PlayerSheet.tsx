import { buildingTotals, getCard, netWorth, propertiesOf, worthOf } from '@rota/game-engine';
import { formatMoney, type BoardSpace, type PlayerId } from '@rota/shared';
import { PawnIcon } from '../../components/art/PawnIcon';
import { Modal } from '../../components/Modal';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { GoalBar } from '../goal/GoalBar';
import { goalProgress } from '../goal/goal';
import { Portfolio } from '../titles/Portfolio';
import { botHint, botTitle } from './botText';

interface PlayerSheetProps {
  playerId: PlayerId;
  onClose: () => void;
  onSelectSpace: (space: BoardSpace) => void;
  onTrade: (playerId: PlayerId) => void;
}

/** Patrimônio aberto de um participante: no jogo de mesa, todos veem os títulos de todos. */
export function PlayerSheet({ playerId, onClose, onSelectSpace, onTrade }: PlayerSheetProps) {
  const game = useGame();
  const myId = useMyId();
  const player = game.players[playerId]!;
  const botLevel = useClient((state) => state.room?.settings.botLevel ?? 'SHARP');
  const seat = useClient((state) => (state.local ? null : state.room)?.players.find(({ id }) => id === playerId));
  const { houses, hotels } = buildingTotals(game, playerId);
  const canTrade =
    playerId !== myId && player.status === 'ACTIVE' && game.players[myId]?.status === 'ACTIVE' && game.phase !== 'GAME_OVER';

  const goal = goalProgress(game, playerId);
  const worth = worthOf(game, playerId);
  const titles = propertiesOf(game, playerId);
  const mortgaged = titles.filter((id) => game.properties[id]!.mortgaged).length;
  const debts = game.debts.filter(({ debtorId }) => debtorId === playerId);
  const { buildingSalePercent } = game.ruleset.economy;
  const facts: [label: string, value: number][] = [
    ['Em caixa', worth.cash],
    [`Títulos: ${titles.length}${mortgaged > 0 ? `, com ${mortgaged} em hipoteca` : ''}`, worth.titles],
    [`Casas e hotéis: ${houses} e ${hotels}`, worth.buildings],
    ['Patrimônio', netWorth(game, playerId)],
  ];
  return (
    <Modal
      title={player.name}
      onClose={onClose}
      width="28rem"
      header={
        <div className="flex items-center gap-3 px-5 pt-5 pr-14">
          <PawnIcon pawn={player.pawn} color={player.color} className="size-14" />
          <h2 className="text-2xl font-extrabold">{player.name}</h2>
        </div>
      }
    >
      <dl className="px-5 pt-4">
        {facts.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-3 py-0.5 last:mt-1 last:border-t-2 last:border-tinta last:pt-1.5 last:text-lg last:font-extrabold"
          >
            <dt>{label}</dt>
            <dd className="dinheiro">{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
      {goal !== null && (
        <div className="px-5 pt-1">
          <GoalBar percent={goal} onPaper />
          <p className="pt-1 text-sm leading-snug font-semibold">
            {goal === 100 ? `Na meta de ${formatMoney(game.worthGoal!)}: vence se começar a próxima vez com ela.` : `${goal}% da meta de ${formatMoney(game.worthGoal!)}.`}
          </p>
        </div>
      )}
      <p className="px-5 pt-1 pb-4 text-sm leading-snug text-tinta-media">
        Hipotecado vale o preço menos o resgate. Construções, {buildingSalePercent}% do que custaram.
      </p>
      {seat?.isBot && (
        <p className="px-5 pb-4 text-sm leading-snug">
          <strong>{botTitle(player.name, botLevel)}</strong> {botHint(player.name, botLevel)}
        </p>
      )}
      {seat?.playedByBot && (
        <p className="px-5 pb-4 text-sm leading-snug">
          Sem conexão. Um bot joga no lugar até a volta, e recusa toda proposta de troca.
        </p>
      )}
      {debts.map(({ creditorId, amount }, i) => (
        <p key={i} className="px-5 pb-4 font-bold text-coral">
          Deve {formatMoney(amount)} {creditorId === 'BANK' ? 'ao banco' : `a ${game.players[creditorId]!.name}`}.
        </p>
      ))}
      {player.heldCards.length > 0 && (
        <p className="px-5 pb-4 text-sm">
          Guarda a carta {new Intl.ListFormat('pt-BR').format(player.heldCards.map((id) => getCard(id).name))}.
        </p>
      )}
      <div className="bg-mesa px-4 py-4 text-papel">
        <Portfolio game={game} playerId={playerId} onSelect={onSelectSpace} emptyText="Ainda não tem títulos." />
      </div>
      {canTrade && (
        <div className="p-4">
          <button type="button" className="botao botao-ouro w-full" onClick={() => onTrade(playerId)}>
            Negociar com {player.name}
          </button>
        </div>
      )}
    </Modal>
  );
}
