import { actingPlayerId, propertiesOf } from '@rota/game-engine';
import { formatMoney, type PlayerId, type PlayerState } from '@rota/shared';
import { KeyRound, Lock, ScrollText, WifiOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { PLAYER_HEX } from '../../components/art/palette';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';

interface PlayerListProps {
  onSelect: (playerId: PlayerId) => void;
  /** Faixa horizontal compacta, para celular. */
  strip?: boolean;
}

export function PlayerList({ onSelect, strip = false }: PlayerListProps) {
  const game = useGame();
  const myId = useMyId();
  const room = useClient((state) => state.room);
  const cash = useClient((state) => state.scene.cash);
  const floats = useClient((state) => state.scene.floats);
  const actingId = actingPlayerId(game) ?? game.currentPlayerId;

  return (
    <ul className={strip ? 'rolagem flex gap-2 overflow-x-auto p-1' : 'space-y-2'} aria-label="Jogadores">
      {game.order.map((id) => (
        <li key={id} className={strip ? 'shrink-0' : ''}>
          <PlayerCard
            player={game.players[id]!}
            isMe={id === myId}
            isActing={game.phase !== 'GAME_OVER' && id === actingId}
            connected={room?.players.find((player) => player.id === id)?.connected ?? false}
            cash={cash[id] ?? 0}
            float={floats[id]}
            titles={propertiesOf(game, id).length}
            strip={strip}
            onSelect={onSelect}
          />
        </li>
      ))}
    </ul>
  );
}

interface PlayerCardProps {
  player: PlayerState;
  isMe: boolean;
  isActing: boolean;
  connected: boolean;
  cash: number;
  float: { id: number; amount: number } | undefined;
  titles: number;
  strip: boolean;
  onSelect: (playerId: PlayerId) => void;
}

const STATUS = { BANKRUPT: 'Faliu', ABANDONED: 'Saiu da partida' } as const;

function PlayerCard({ player, isMe, isActing, connected, cash, float, titles, strip, onSelect }: PlayerCardProps) {
  const isOut = player.status !== 'ACTIVE';
  const ref = useRef<HTMLButtonElement>(null);
  // Na faixa do celular, quem está na vez sempre aparece.
  useEffect(() => {
    if (strip && isActing) ref.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [strip, isActing]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onSelect(player.id)}
      data-jogador={player.name}
      className={`relative flex w-full items-center text-left ${strip ? 'gap-2 py-1.5 pr-3 pl-1.5' : 'gap-3 py-2 pr-3 pl-2'} rounded-lg ${
        isActing ? 'sobre-papel bg-papel text-tinta' : 'bg-mesa-alta text-papel hover:bg-mesa-linha'
      } ${isOut ? 'opacity-55' : ''}`}
      style={{ boxShadow: `inset 6px 0 0 ${PLAYER_HEX[player.color]}` }}
      aria-label={`${player.name}${isMe ? ' (você)' : ''}, ${isOut ? STATUS[player.status as 'BANKRUPT'] : formatMoney(cash)}. Ver patrimônio`}
    >
      <PawnIcon pawn={player.pawn} color={player.color} className={`shrink-0 ${strip ? 'ml-1 size-9' : 'ml-1.5 size-11'}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 leading-tight font-bold">
          <span className="truncate">{player.name}</span>
          {isMe && <span className="text-xs font-semibold opacity-70">você</span>}
          {player.jailed && (
            <span className="flex shrink-0 items-center gap-1 rounded-sm bg-tinta px-1.5 text-xs font-bold text-papel">
              <Lock className="size-3" aria-hidden="true" />
              <span className={strip ? 'sr-only' : ''}>Detido</span>
            </span>
          )}
          {!isOut && !connected && <WifiOff className="size-4 shrink-0 text-coral" aria-label="Sem conexão" />}
        </span>
        <span className={`dinheiro block ${strip ? 'text-base' : 'text-lg'} leading-tight`} data-saldo={player.name}>
          {isOut ? STATUS[player.status as 'BANKRUPT'] : formatMoney(cash)}
        </span>
        {!strip && !isOut && (
          <span className={`flex flex-wrap items-center gap-x-3 text-xs font-semibold ${isActing ? 'text-tinta-media' : 'text-nevoa'}`}>
            <span className="flex items-center gap-1">
              <ScrollText className="size-3.5" aria-hidden="true" />
              {titles === 1 ? '1 título' : `${titles} títulos`}
            </span>
            {player.heldCards.length > 0 && (
              <span className="flex items-center gap-1">
                <KeyRound className="size-3.5" aria-hidden="true" />
                {player.heldCards.length === 1 ? 'carta de saída' : `${player.heldCards.length} cartas de saída`}
              </span>
            )}
          </span>
        )}
      </span>
      {float && (
        <span
          key={float.id}
          className={`valor-flutuante dinheiro pointer-events-none absolute -top-1 right-2 rounded-sm px-1.5 text-sm text-white ${
            float.amount > 0 ? 'bg-esmeralda' : 'bg-coral'
          }`}
          aria-hidden="true"
        >
          {float.amount > 0 ? '+' : '−'} {formatMoney(Math.abs(float.amount))}
        </span>
      )}
    </button>
  );
}
