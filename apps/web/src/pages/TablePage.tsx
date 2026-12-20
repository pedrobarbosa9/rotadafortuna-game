import { actingPlayerId } from '@rota/game-engine';
import { BRAND, type BoardSpace, type PlayerId } from '@rota/shared';
import { Handshake, History, ScrollText, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Logo } from '../components/art/Logo';
import { Board } from '../features/board/Board';
import { EliminationNotice } from '../features/endgame/EliminationNotice';
import { VictoryScreen } from '../features/endgame/VictoryScreen';
import { HistoryPanel } from '../features/history/HistoryPanel';
import { PlayerList } from '../features/players/PlayerList';
import { PlayerSheet } from '../features/players/PlayerSheet';
import { ActionPanel } from '../features/stage/ActionPanel';
import { RecentSummary, TableDice, TurnPlate } from '../features/stage/TurnHeader';
import { RoomInfo } from '../features/table/RoomInfo';
import { ZoomableBoard } from '../features/table/ZoomableBoard';
import { Portfolio } from '../features/titles/Portfolio';
import { SpaceModal } from '../features/titles/SpaceModal';
import { TradeBuilder, type TradeDraft } from '../features/trade/TradeBuilder';
import { TradeOffers } from '../features/trade/TradeOffers';
import { EMPTY_SIDE } from '../features/trade/tradeValue';
import { useGame, useMyId } from '../hooks/useGame';
import { useIsDesk } from '../hooks/useMediaQuery';
import { useClient } from '../services/store';

type Overlay =
  | { kind: 'space'; space: BoardSpace }
  | { kind: 'player'; playerId: PlayerId }
  | { kind: 'trade'; draft: TradeDraft }
  | null;

const NO_TITLES = 'Você ainda não tem títulos. Pare em um terreno livre para comprar o primeiro.';

/** A mesa de jogo. Aqui só se decide o que abrir; regras e animações vivem em outros lugares. */
export function TablePage() {
  const game = useGame();
  const myId = useMyId();
  const isDesk = useIsDesk();
  const busy = useClient((state) => state.scene.busy);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [hidResult, setHidResult] = useState(false);

  const close = useCallback(() => setOverlay(null), []);
  const openSpace = useCallback((space: BoardSpace) => setOverlay({ kind: 'space', space }), []);
  const openPlayer = useCallback((playerId: PlayerId) => setOverlay({ kind: 'player', playerId }), []);
  const openTrade = useCallback((draft: TradeDraft = {}) => setOverlay({ kind: 'trade', draft }), []);

  const shared = {
    canTrade: game.players[myId]?.status === 'ACTIVE' && game.phase !== 'GAME_OVER',
    openSpace,
    openPlayer,
    openTrade,
    showResult: () => setHidResult(false),
  };
  const isMyTurn = actingPlayerId(game) === myId;
  // Quem deixou a partida em outra aba percebe pela barra do navegador.
  useEffect(() => {
    document.title = isMyTurn ? `Sua vez! ${BRAND.name}` : BRAND.name;
    return () => {
      document.title = BRAND.name;
    };
  }, [isMyTurn]);

  const showVictory = game.phase === 'GAME_OVER' && !busy && !hidResult;

  return (
    <>
      <h1 className="sr-only">Mesa de jogo</h1>
      {isDesk ? <DeskTable {...shared} /> : <MobileTable {...shared} />}

      {overlay?.kind === 'space' && (
        <SpaceModal
          key={overlay.space.id}
          space={overlay.space}
          onClose={close}
          onTrade={(toId, propertyId) =>
            openTrade({ toId, request: { ...EMPTY_SIDE, propertyIds: [propertyId] } })
          }
        />
      )}
      {overlay?.kind === 'player' && (
        <PlayerSheet
          playerId={overlay.playerId}
          onClose={close}
          onSelectSpace={openSpace}
          onTrade={(toId) => openTrade({ toId })}
        />
      )}
      {overlay?.kind === 'trade' && <TradeBuilder draft={overlay.draft} onClose={close} />}
      {showVictory ? <VictoryScreen onClose={() => setHidResult(true)} /> : <EliminationNotice />}
    </>
  );
}

interface TableProps {
  canTrade: boolean;
  openSpace: (space: BoardSpace) => void;
  openPlayer: (playerId: PlayerId) => void;
  openTrade: (draft?: TradeDraft) => void;
  showResult: () => void;
}

function TableBoard({ onSelect, children }: { onSelect: (space: BoardSpace) => void; children: React.ReactNode }) {
  const game = useGame();
  const positions = useClient((state) => state.scene.positions);
  const highlight = useClient((state) => state.scene.highlight);
  const gliding = useClient((state) => state.scene.gliding);
  const players = game.order.map((id) => game.players[id]!).filter((player) => player.status === 'ACTIVE');
  return (
    <Board
      players={players}
      positions={positions}
      properties={game.properties}
      economy={game.ruleset.economy}
      currentPlayerId={game.phase === 'GAME_OVER' ? null : game.currentPlayerId}
      highlight={highlight}
      gliding={gliding}
      onSelect={onSelect}
    >
      {children}
    </Board>
  );
}

function DeskTable({ canTrade, openSpace, openPlayer, openTrade, showResult }: TableProps) {
  const game = useGame();
  const myId = useMyId();
  return (
    <main className="grid h-dvh grid-cols-[minmax(15rem,18rem)_auto_minmax(16rem,21rem)] justify-center gap-4 p-3">
      <aside className="flex min-h-0 flex-col gap-4 pt-1">
        <RoomInfo />
        <div className="rolagem min-h-0 flex-1 overflow-y-auto pt-1">
          <PlayerList onSelect={openPlayer} />
        </div>
      </aside>

      <section aria-label="Tabuleiro" className="aspect-square h-[calc(100dvh-2.2rem)] max-w-[calc(100vw-34rem)] self-center">
        <TableBoard onSelect={openSpace}>
          <div className="relative flex h-full flex-col items-center justify-evenly gap-2 p-4">
            <Logo className="absolute top-[2cqw] left-[2cqw] text-[3.6cqw]" />
            <TurnPlate />
            <TableDice size="clamp(2.4rem, 5.5vh, 3.4rem)" />
            <ActionPanel onTrade={() => openTrade()} onShowResult={showResult} />
            <RecentSummary count={3} />
          </div>
        </TableBoard>
      </section>

      <aside className="flex min-h-0 flex-col gap-3 pt-1">
        <TradeOffers onCounter={openTrade} />
        <section className="flex max-h-[52%] min-h-0 flex-col">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">Meus títulos</h2>
            {canTrade && (
              <button type="button" className="botao botao-mesa botao-compacto" onClick={() => openTrade()}>
                <Handshake className="size-4" aria-hidden="true" />
                Negociar
              </button>
            )}
          </div>
          <div className="rolagem min-h-0 overflow-y-auto">
            <Portfolio game={game} playerId={myId} onSelect={openSpace} emptyText={NO_TITLES} />
          </div>
        </section>
        <section className="flex min-h-0 flex-1 flex-col border-t-2 border-mesa-linha pt-3">
          <h2 className="mb-1 text-lg font-extrabold">Histórico</h2>
          <HistoryPanel className="min-h-0 flex-1" />
        </section>
      </aside>
    </main>
  );
}

/**
 * No celular o tabuleiro ocupa quase a tela toda. Quando a decisão é desta pessoa, o painel vem
 * para a área visível; enquanto a jogada dela se anima, o tabuleiro volta. Nunca mexe na rolagem
 * por causa das jogadas dos outros.
 */
function useFollowDecision(): RefObject<HTMLDivElement | null> {
  const game = useGame();
  const myId = useMyId();
  const busy = useClient((state) => state.scene.busy);
  const ref = useRef<HTMLDivElement>(null);
  const isMine = actingPlayerId(game) === myId || (game.auction?.activeBidders.includes(myId) ?? false);
  useEffect(() => {
    if (!isMine) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (busy) window.scrollTo({ top: 0, behavior });
    else ref.current?.scrollIntoView({ block: 'nearest', behavior });
  }, [isMine, busy, game.phase]);
  return ref;
}

type Drawer = 'titles' | 'history' | null;

function MobileTable({ canTrade, openSpace, openPlayer, openTrade, showResult }: TableProps) {
  const game = useGame();
  const myId = useMyId();
  const [drawer, setDrawer] = useState<Drawer>(null);
  const decision = useFollowDecision();
  const tab = 'flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-bold';
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <div className="px-2 pt-2">
        <PlayerList onSelect={openPlayer} strip />
      </div>
      <section aria-label="Tabuleiro" className="px-1 pt-1">
        <ZoomableBoard followId={actingPlayerId(game) ?? game.currentPlayerId}>
          <TableBoard onSelect={openSpace}>
            <div className="relative flex h-full flex-col items-center justify-evenly">
              <Logo className="text-[9cqw]" />
              <TableDice size="clamp(2rem, 9vw, 3.4rem)" />
            </div>
          </TableBoard>
        </ZoomableBoard>
      </section>

      <div className="flex flex-1 flex-col items-center gap-3 px-3 pt-4 pb-24">
        <TurnPlate />
        <div className="w-full">
          <TradeOffers onCounter={openTrade} />
        </div>
        {/* A margem deixa o painel acima da barra fixa do rodapé. */}
        <div ref={decision} className="flex w-full scroll-mb-24 justify-center">
          <ActionPanel onTrade={() => openTrade()} onShowResult={showResult} />
        </div>
        <RecentSummary count={2} />
      </div>

      {drawer && (
        <section className="aparecer fixed inset-x-0 bottom-0 z-20 flex max-h-[70dvh] flex-col rounded-t-2xl border-t-2 border-mesa-linha bg-mesa px-4 pt-3 pb-20">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{drawer === 'titles' ? 'Meus títulos' : 'Histórico'}</h2>
            <button type="button" className="p-2" aria-label="Fechar painel" onClick={() => setDrawer(null)}>
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          {drawer === 'titles' ? (
            <div className="rolagem space-y-4 overflow-y-auto">
              <Portfolio game={game} playerId={myId} onSelect={openSpace} emptyText={NO_TITLES} />
              <RoomInfo />
            </div>
          ) : (
            <HistoryPanel className="min-h-0 flex-1" />
          )}
        </section>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t-2 border-mesa-linha bg-mesa-alta pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          className={`${tab} ${drawer === 'titles' ? 'text-ouro' : ''}`}
          aria-expanded={drawer === 'titles'}
          onClick={() => setDrawer(drawer === 'titles' ? null : 'titles')}
        >
          <ScrollText className="size-5" aria-hidden="true" />
          Títulos e sala
        </button>
        <button type="button" className={`${tab} disabled:opacity-40`} disabled={!canTrade} onClick={() => openTrade()}>
          <Handshake className="size-5" aria-hidden="true" />
          Negociar
        </button>
        <button
          type="button"
          className={`${tab} ${drawer === 'history' ? 'text-ouro' : ''}`}
          aria-expanded={drawer === 'history'}
          onClick={() => setDrawer(drawer === 'history' ? null : 'history')}
        >
          <History className="size-5" aria-hidden="true" />
          Histórico
        </button>
      </nav>
    </main>
  );
}
