import { BRAND, type BoardSpace, type PlayerId } from '@rota/shared';
import { Handshake, SmilePlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { LiveRegion } from '../components/LiveRegion';
import { ConfirmModal } from '../components/Modal';
import { EndingNotice } from '../features/ending/EndingNotice';
import { EliminationNotice } from '../features/endgame/EliminationNotice';
import { VictoryScreen } from '../features/endgame/VictoryScreen';
import { TopicHelp } from '../features/help/TopicHelp';
import { LessonGuide } from '../features/lesson/LessonGuide';
import { ReactionPicker } from '../features/reactions/ReactionPicker';
import { HistoryPanel } from '../features/history/HistoryPanel';
import { PlayerColumn } from '../features/players/PlayerList';
import { PlayerSheet } from '../features/players/PlayerSheet';
import { ActionPanel } from '../features/stage/ActionPanel';
import { DeadlineNotice } from '../features/stage/DeadlineNotice';
import { MomentCard } from '../features/stage/MomentCard';
import { TableDice, TurnPlate } from '../features/stage/TurnHeader';
import { GoalWarnings } from '../features/goal/GoalWarnings';
import { EndWarnings } from '../features/table/MatchClock';
import { MobileTable, type TableProps } from '../features/table/MobileTable';
import { TableBoard } from '../features/table/TableBoard';
import { TableStatus } from '../features/table/TableStatus';
import { tabTitle } from '../features/table/tabTitle';
import { ManageSheet } from '../features/titles/ManageSheet';
import { Portfolio } from '../features/titles/Portfolio';
import { SpaceModal } from '../features/titles/SpaceModal';
import { TradeBuilder, type TradeDraft } from '../features/trade/TradeBuilder';
import { TradeOffers } from '../features/trade/TradeOffers';
import { EMPTY_SIDE } from '../features/trade/tradeValue';
import { useBackGuard } from '../hooks/useBackGuard';
import { useGame, useMyId } from '../hooks/useGame';
import { useResetOnEnd } from '../hooks/useResetOnEnd';
import { useIsDesk } from '../hooks/useMediaQuery';
import { navigate } from '../hooks/useRoute';
import { useClient } from '../services/store';

type Overlay =
  | { kind: 'space'; space: BoardSpace }
  | { kind: 'player'; playerId: PlayerId }
  | { kind: 'trade'; draft: TradeDraft }
  | { kind: 'build' }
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
  const [isLeaving, setIsLeaving] = useState(false);
  useResetOnEnd(() => {
    setOverlay(null);
    setIsLeaving(false);
  });

  const close = useCallback(() => setOverlay(null), []);
  const openSpace = useCallback((space: BoardSpace) => setOverlay({ kind: 'space', space }), []);
  const openPlayer = useCallback((playerId: PlayerId) => setOverlay({ kind: 'player', playerId }), []);
  const openTrade = useCallback((draft: TradeDraft = {}) => setOverlay({ kind: 'trade', draft }), []);
  const openBuild = useCallback(() => setOverlay({ kind: 'build' }), []);

  const isLocal = useClient((state) => state.local !== null);
  const isPlaying = game.players[myId]?.status === 'ACTIVE' && game.phase !== 'GAME_OVER';
  const askToLeave = useCallback(() => setIsLeaving(true), []);
  // Sair da lição não deixa ninguém esperando.
  useBackGuard(isPlaying && !isLocal, askToLeave);

  const shared = {
    canTrade: isPlaying && !isLocal,
    openSpace,
    openPlayer,
    openTrade,
    openBuild,
    showResult: () => setHidResult(false),
  };
  const title = tabTitle(game, myId);
  useEffect(() => {
    document.title = title;
    return () => {
      document.title = BRAND.name;
    };
  }, [title]);

  // No fim do replay, a mesa continua à vista: o resultado já foi mostrado quando a partida acabou.
  const showVictory = !isLocal && game.phase === 'GAME_OVER' && !busy && !hidResult;

  return (
    <>
      <h1 className="sr-only">Mesa de jogo</h1>
      <LiveRegion />
      {!isLocal && game.clock && <EndWarnings />}
      {!isLocal && game.worthGoal !== null && <GoalWarnings />}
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
      {overlay?.kind === 'build' && <ManageSheet initialTask="build" onSelect={openSpace} onClose={close} />}
      {overlay?.kind === 'trade' && <TradeBuilder draft={overlay.draft} onClose={close} />}
      {isLeaving && (
        <ConfirmModal
          title="Sair da mesa?"
          text="Seu lugar fica guardado: para voltar, use o botão que aparece no início, ou abra o convite de novo. Se você demorar, os outros podem seguir sem você."
          confirmLabel="Ir para o início"
          cancelLabel="Continuar jogando"
          onClose={() => setIsLeaving(false)}
          onConfirm={() => navigate('/')}
        />
      )}
      {showVictory ? <VictoryScreen onClose={() => setHidResult(true)} /> : <EliminationNotice />}
    </>
  );
}

function DeskTable({ canTrade, openSpace, openPlayer, openTrade, openBuild, showResult }: TableProps) {
  const game = useGame();
  const myId = useMyId();
  const canReact = useClient((state) => state.session !== null && state.local === null);
  const [isReacting, setIsReacting] = useState(false);
  useResetOnEnd(() => setIsReacting(false));
  // Quem só assiste acompanha os títulos de quem está jogando.
  const shown = game.players[myId] ?? game.players[game.currentPlayerId]!;
  const offers = game.trades.filter(({ toId }) => toId === myId).length;
  return (
    <main className="grid h-dvh grid-cols-[minmax(15rem,18rem)_auto_minmax(16rem,21rem)] justify-center gap-4 p-3">
      <aside className="flex min-h-0 flex-col gap-4 pt-1">
        <TableStatus />
        <PlayerColumn onSelect={openPlayer} />
        {canReact && (
          <button type="button" className="botao botao-mesa botao-compacto shrink-0" onClick={() => setIsReacting(true)}>
            <SmilePlus className="size-4" aria-hidden="true" />
            Reagir
          </button>
        )}
        {isReacting && <ReactionPicker onClose={() => setIsReacting(false)} />}
      </aside>

      <section aria-label="Tabuleiro" className="aspect-square w-[min(calc(100dvh-2.2rem),calc(100vw-34rem))] self-center">
        <TableBoard onSelect={openSpace}>
          <div data-decisao tabIndex={-1} className="relative flex h-full flex-col items-center justify-evenly gap-2 p-4">
            <TopicHelp topic="tabuleiro" className="absolute! top-[1.5cqw] right-[1.5cqw]" />
            <TurnPlate />
            <TableDice size="clamp(2.4rem, 5.5vh, 3.4rem)" />
            <DeadlineNotice />
            <LessonGuide />
            <ActionPanel onTrade={openTrade} onBuild={openBuild} onShowResult={showResult} />
            <MomentCard />
          </div>
        </TableBoard>
      </section>

      <aside className="flex min-h-0 flex-col gap-3 pt-1">
        {/* O que pede resposta rola aqui dentro. Solto, duas propostas já levavam os títulos e o histórico para fora da tela. */}
        <div className="rolagem max-h-[56%] shrink-0 space-y-2 overflow-y-auto empty:hidden">
          <EndingNotice />
          {offers > 1 && <h2 className="text-lg font-extrabold">{offers} propostas para você</h2>}
          <TradeOffers onCounter={openTrade} />
        </div>
        {/* Os títulos ocupam o que precisam, e só cedem o mínimo do histórico. Com propostas em cima, é ele que cede. */}
        <section className="flex min-h-0 flex-col">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-1 text-lg font-extrabold">
              {shown.id === myId ? 'Meus títulos' : `Títulos de ${shown.name}`}
              <TopicHelp topic="gestao" className="-my-1" />
            </h2>
            {canTrade && (
              <button type="button" className="botao botao-papel botao-compacto" onClick={() => openTrade()}>
                <Handshake className="size-4" aria-hidden="true" />
                Negociar
              </button>
            )}
          </div>
          <div className="rolagem min-h-0 overflow-y-auto">
            <Portfolio game={game} playerId={shown.id} onSelect={openSpace} emptyText={shown.id === myId ? NO_TITLES : 'Ainda não tem títulos.'} />
          </div>
        </section>
        <section className={`flex flex-1 flex-col border-t-2 border-mesa-linha pt-3 ${offers > 0 ? 'min-h-28' : 'min-h-[34%]'}`}>
          <h2 className="mb-1 text-lg font-extrabold">Histórico</h2>
          <HistoryPanel className="min-h-0 flex-1" />
        </section>
      </aside>
    </main>
  );
}
