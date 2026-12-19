import { buildingTotals, getCard, netWorth, propertiesOf } from '@rota/game-engine';
import { formatMoney, type BoardSpace, type PlayerId } from '@rota/shared';
import { PawnIcon } from '../../components/art/PawnIcon';
import { Modal } from '../../components/Modal';
import { useGame, useMyId } from '../../hooks/useGame';
import { Portfolio } from '../titles/Portfolio';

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
  const { houses, hotels } = buildingTotals(game, playerId);
  const canTrade =
    playerId !== myId && player.status === 'ACTIVE' && game.players[myId]?.status === 'ACTIVE' && game.phase !== 'GAME_OVER';

  const facts = [
    ['Em caixa', formatMoney(player.cash)],
    ['Patrimônio', formatMoney(netWorth(game, playerId))],
    ['Títulos', String(propertiesOf(game, playerId).length)],
    ['Casas e hotéis', `${houses} e ${hotels}`],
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
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-5 py-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-tinta-media">{label}</dt>
            <dd className="dinheiro text-lg leading-tight">{value}</dd>
          </div>
        ))}
      </dl>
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
