import { actingPlayerId, propertiesOf } from '@rota/game-engine';
import { formatMoney, type PlayerId, type PlayerState, type RoomPlayerView } from '@rota/shared';
import { Bot, Flag, KeyRound, Lock, ScrollText, WifiOff } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { PLAYER_HEX } from '../../components/art/palette';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { GoalBar } from '../goal/GoalBar';
import { goalProgress } from '../goal/goal';
import { ReactionBubble } from '../reactions/ReactionBubble';

/** `card`: com folga. `row`: a coluna do computador quando falta altura. `grid`: o alto do celular. */
type Look = 'card' | 'row' | 'grid';

interface PlayerListProps {
  onSelect: (playerId: PlayerId) => void;
  look: Look;
}

/** Colunas para a grade nunca ter mais de duas linhas. */
const COLUMNS: Record<number, string> = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4 deitado:grid-cols-2', 5: 'grid-cols-3 md:grid-cols-5 deitado:grid-cols-3', 6: 'grid-cols-3 md:grid-cols-6 deitado:grid-cols-3' };

/** A altura de um cartão com folga, contando o espaço até o próximo. Cresce com a letra da pessoa. */
const CARD_REM = 5.2;
const remOf = (px: number): number => px / parseFloat(getComputedStyle(document.documentElement).fontSize);

/**
 * A coluna do computador. O saldo de todos precisa estar à vista ao mesmo tempo: se os cartões não couberem, como em uma
 * mesa de seis no notebook, viram linhas.
 */
export function PlayerColumn({ onSelect }: Pick<PlayerListProps, 'onSelect'>) {
  const count = useGame().order.length;
  const area = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(Infinity);
  useLayoutEffect(() => {
    const element = area.current!;
    // A altura vem do que sobra na coluna, e não do conteúdo: trocar de forma não a muda.
    const observer = new ResizeObserver(() => setHeight(remOf(element.clientHeight)));
    setHeight(remOf(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={area} className="rolagem min-h-0 flex-1 overflow-y-auto pt-1">
      <PlayerList onSelect={onSelect} look={height < count * CARD_REM ? 'row' : 'card'} />
    </div>
  );
}

const LISTS: Record<Look, string> = { card: 'space-y-2', row: 'space-y-1', grid: 'grid gap-1' };

export function PlayerList({ onSelect, look }: PlayerListProps) {
  const game = useGame();
  const myId = useMyId();
  // Em uma partida só deste navegador, a sala não diz quem está presente.
  const room = useClient((state) => (state.local ? null : state.room));
  // Na lição, a pessoa já se chama "Você".
  const isLesson = useClient((state) => state.local?.kind === 'lesson');
  const cash = useClient((state) => state.scene.cash);
  const floats = useClient((state) => state.scene.floats);
  const jailed = useClient((state) => state.scene.jailed);
  const actingId = actingPlayerId(game) ?? game.currentPlayerId;

  return (
    <ul
      className={`${LISTS[look]} ${look === 'grid' ? (COLUMNS[game.order.length] ?? 'grid-cols-3') : ''}`}
      aria-label="Jogadores"
    >
      {game.order.map((id) => (
        <li key={id} className="min-w-0">
          <PlayerCard
            player={game.players[id]!}
            isMe={id === myId && !isLesson}
            isJailed={jailed[id] === true}
            isActing={game.phase !== 'GAME_OVER' && id === actingId}
            seat={room?.players.find((player) => player.id === id)}
            cash={cash[id] ?? 0}
            float={floats[id]}
            titles={propertiesOf(game, id).length}
            goal={goalProgress(game, id)}
            look={look}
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
  isJailed: boolean;
  isActing: boolean;
  seat: RoomPlayerView | undefined;
  cash: number;
  float: { id: number; amount: number } | undefined;
  titles: number;
  /** Quanto da meta de patrimônio a pessoa tem, em porcentagem. Nulo na mesa sem meta. */
  goal: number | null;
  look: Look;
  onSelect: (playerId: PlayerId) => void;
}

/** O símbolo se repete em todos os cartões; menor, ele cede o espaço ao número. */
function SmallCurrency({ text }: { text: string }) {
  const [symbol, ...rest] = text.split('\u00a0');
  return (
    <>
      <span className="text-[0.7em] opacity-75">{symbol}{'\u00a0'}</span>
      {rest.join('\u00a0')}
    </>
  );
}

function JailMark({ isLong = false }: { isLong?: boolean }) {
  return (
    <span className={`flex shrink-0 items-center gap-1 rounded-sm bg-tinta text-xs font-bold text-papel ${isLong ? 'px-1.5' : 'p-0.5'}`}>
      <Lock className="size-3" aria-hidden="true" />
      <span className={isLong ? '' : 'sr-only'}>Na detenção</span>
    </span>
  );
}

const STATUS = { BANKRUPT: 'Faliu', ABANDONED: 'Saiu da partida' } as const;

const BOXES: Record<Look, string> = {
  card: 'flex items-center gap-3 py-2 pr-3 pl-2',
  row: 'flex items-center gap-2 py-0.5 pr-3 pl-2',
  // O saldo ganha uma linha só dele, para nunca ser cortado.
  grid: 'grid min-h-11 grid-cols-[auto_minmax(0,1fr)] content-center items-center gap-x-1 py-0.5 pr-1 pl-2.5',
};
/** Lugar para a barra da meta embaixo do saldo. A linha não pode crescer: seis delas já enchem a coluna de um notebook. */
const GOAL_SPACE: Record<Look, string> = { card: '', row: 'pt-0 pb-1', grid: 'pb-1.5' };
/** O peão em um disco claro da cor dele: sobre o azul da mesa, o contorno escuro sumiria. */
const PAWNS: Record<Look, string> = { card: 'ml-2 size-12 p-1', row: 'ml-1.5 size-8 p-0.5', grid: 'size-5.5 p-px' };
const TEXTS: Record<Look, string> = { card: 'min-w-0 flex-1', row: 'grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center', grid: 'contents' };
const NAMES: Record<Look, string> = { card: 'gap-1.5', row: 'col-span-2 gap-1.5 text-[0.9rem]', grid: 'gap-1 text-[0.8rem]' };
/** Na grade, com seis na mesa e a letra do aparelho grande, o saldo encolhe para caber: cortado, ele diria outro valor. */
const AMOUNTS: Record<Look, string> = { card: 'text-lg', row: 'text-base', grid: 'col-span-2 text-base' };

function PlayerCard({ player, isMe, isJailed, isActing, seat, cash, float, titles, goal, look, onSelect }: PlayerCardProps) {
  const compact = look === 'grid';
  const isOut = player.status !== 'ACTIVE';
  /** Só os números: por extenso, com o selo da detenção ao lado, o cartão ganharia uma linha e empurraria os outros. */
  const isTight = look === 'row' || isJailed;
  const isBot = seat?.isBot === true || seat?.playedByBot === true;

  return (
    <button
      type="button"
      onClick={() => onSelect(player.id)}
      data-jogador={player.name}
      className={`relative w-full rounded-lg text-left ${BOXES[look]} ${goal !== null ? GOAL_SPACE[look] : ''} ${isActing ? 'sobre-papel bg-papel text-tinta' : 'bg-mesa-alta text-papel hover:bg-mesa-linha'} ${isOut ? 'opacity-55' : ''}`}
      style={{ boxShadow: `inset 6px 0 0 ${PLAYER_HEX[player.color]}` }}
      aria-label={`${player.name}${isMe ? ' (você)' : ''}${isBot ? ' (bot)' : ''}, ${isOut ? STATUS[player.status as 'BANKRUPT'] : formatMoney(cash)}${isJailed && !isOut ? ', na detenção' : ''}${goal === null ? '' : goal === 100 ? ', na meta' : `, ${goal}% da meta`}. Ver patrimônio`}
    >
      <span className={`shrink-0 rounded-full ${PAWNS[look]}`} style={{ background: `color-mix(in srgb, ${PLAYER_HEX[player.color]} 26%, #fffdf7)` }}>
        <PawnIcon pawn={player.pawn} color={player.color} className="size-full" />
      </span>
      <span className={TEXTS[look]}>
        <span className={`flex items-center leading-tight font-bold ${NAMES[look]}`}>
          <span className="truncate">{player.name}</span>
          {isMe && <span className="text-xs font-semibold opacity-70">você</span>}
          {isJailed && look !== 'card' && <JailMark />}
          {goal === 100 && <Flag className={`size-4 shrink-0 ${isActing ? 'text-cobalto' : 'text-ouro'}`} aria-label="Na meta" />}
          {isBot && <Bot className="size-4 shrink-0" aria-label={seat.isBot ? 'Bot' : 'Um bot joga por esta pessoa'} />}
          {!isOut && seat?.connected === false && <WifiOff className="size-4 shrink-0 text-coral" aria-label="Sem conexão" />}
        </span>
        <span className={`@container block ${AMOUNTS[look]}`}>
          <span className={`dinheiro block leading-tight ${compact ? 'text-[length:min(1em,17.5cqw)]' : ''}`} data-saldo={player.name}>
            {isOut ? STATUS[player.status as 'BANKRUPT'] : compact ? <SmallCurrency text={formatMoney(cash)} /> : formatMoney(cash)}
          </span>
        </span>
        {!compact && !isOut && (
          <span className={`flex flex-wrap items-center text-xs font-semibold ${isJailed ? 'gap-x-2' : 'gap-x-3'} ${isActing ? 'text-tinta-media' : 'text-nevoa'}`}>
            <span className="flex items-center gap-1">
              <ScrollText className="size-3.5" aria-hidden="true" />
              {isTight ? titles : titles === 1 ? '1 título' : `${titles} títulos`}
            </span>
            {/* Ao lado do nome, o selo por extenso o cortava. */}
            {isJailed && look === 'card' && <JailMark isLong />}
            {player.heldCards.length > 0 && (
              <span className="flex items-center gap-1">
                <KeyRound className="size-3.5" aria-hidden="true" />
                {isTight ? player.heldCards.length : player.heldCards.length === 1 ? 'carta de saída' : `${player.heldCards.length} cartas de saída`}
              </span>
            )}
          </span>
        )}
      </span>
      {goal !== null && <GoalBar percent={goal} onPaper={isActing} className="absolute right-1.5 bottom-0.5 left-3" />}
      <ReactionBubble playerId={player.id} compact={compact} />
      {float && (
        <span
          key={float.id}
          className={`valor-flutuante dinheiro pointer-events-none absolute ${compact ? 'top-0.5 right-0.5' : '-top-1 right-2'} rounded-sm px-1.5 text-sm text-white ${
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
