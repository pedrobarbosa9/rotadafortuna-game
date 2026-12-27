import { actingPlayerId, contenders, getTitle, hasManagementOptions } from '@rota/game-engine';
import type { BoardSpace, PlayerId } from '@rota/shared';
import { Expand, Flag, Handshake, History, Menu, ScrollText, SmilePlus, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Modal } from '../../components/Modal';
import { useGame, useMyId } from '../../hooks/useGame';
import { useResetOnEnd } from '../../hooks/useResetOnEnd';
import { toast, useClient } from '../../services/store';
import { RouteStrip } from '../board/RouteStrip';
import { awaitsMyVote } from '../ending/ending';
import { EndingNotice } from '../ending/EndingNotice';
import { TopicHelp } from '../help/TopicHelp';
import { LessonGuide } from '../lesson/LessonGuide';
import { ReactionPicker } from '../reactions/ReactionPicker';
import { HistoryPanel } from '../history/HistoryPanel';
import { PlayerList } from '../players/PlayerList';
import { ActionPanel } from '../stage/ActionPanel';
import { DeadlineNotice } from '../stage/DeadlineNotice';
import { MomentCard } from '../stage/MomentCard';
import { TableDice, TurnPlate } from '../stage/TurnHeader';
import { ManageSheet, type Task } from '../titles/ManageSheet';
import type { TradeDraft } from '../trade/TradeBuilder';
import { TradeOffers } from '../trade/TradeOffers';
import { BoardViewport } from './BoardViewport';
import { MiniClock } from './MatchClock';
import { Standing } from './Standing';
import { TableBoard } from './TableBoard';
import { TableMenu, toggleFullscreen } from './TableMenu';

export interface TableProps {
  canTrade: boolean;
  openSpace: (space: BoardSpace) => void;
  openPlayer: (playerId: PlayerId) => void;
  openTrade: (draft?: TradeDraft) => void;
  openBuild: () => void;
  showResult: () => void;
}

type Sheet = { kind: 'titles'; task: Task } | { kind: 'offers' } | { kind: 'ending' } | { kind: 'history' } | { kind: 'menu' } | { kind: 'reactions' } | null;

/**
 * Mesa para tocar. Ocupa exatamente a tela, sem rolagem: saldos em cima, tabuleiro no meio e a
 * decisão embaixo, sempre no mesmo lugar. Consultas abrem por cima e fecham sem tirar ninguém da
 * partida. Deitada, o tabuleiro vai para a esquerda e o resto para a direita.
 */
export function MobileTable({ canTrade, openSpace, openPlayer, openTrade, openBuild, showResult }: TableProps) {
  const game = useGame();
  const myId = useMyId();
  const positions = useClient((state) => state.scene.positions);
  const [sheet, setSheet] = useState<Sheet>(null);
  useResetOnEnd(() => setSheet(null));
  const [zoomed, setZoomed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const close = (): void => setSheet(null);
  // Quem só assiste não tem títulos nem com quem negociar, e em uma partida deste navegador ninguém leria uma reação.
  const hasSeat = game.players[myId] !== undefined;
  const canReact = useClient((state) => state.session !== null && state.local === null);

  const followId = actingPlayerId(game) ?? game.currentPlayerId;
  const players = game.order.map((id) => game.players[id]!).filter((player) => player.status === 'ACTIVE');
  const offers = game.trades.filter((trade) => trade.toId === myId).length;
  const sent = game.trades.filter((trade) => trade.fromId === myId).length;
  useDecisionNotice();

  // Respondida a última proposta, não há por que manter a janela aberta.
  if (sheet?.kind === 'offers' && offers === 0) setSheet(null);
  const isAsked = awaitsMyVote(game, myId);
  if (sheet?.kind === 'ending' && !isAsked) setSheet(null);

  return (
    <main className="mesa-toque grid grid-rows-[auto_minmax(0,100vw)_minmax(10.75rem,1fr)_auto] overflow-hidden deitado:grid-cols-[min(100dvh,60vw)_minmax(0,1fr)] deitado:grid-rows-[auto_minmax(0,1fr)_auto] teclado:grid-cols-1 teclado:grid-rows-[minmax(0,1fr)]">
      <div className="px-1.5 pt-1.5 pb-1 deitado:col-start-2 deitado:pt-2 deitado:pr-2 teclado:hidden">
        <PlayerList onSelect={openPlayer} look="grid" />
      </div>

      <section
        aria-label="Tabuleiro"
        className="min-h-0 px-1 pb-1 deitado:col-start-1 deitado:row-span-3 deitado:row-start-1 deitado:p-1.5 teclado:hidden"
      >
        <BoardViewport followId={followId} zoomed={zoomed} onZoom={setZoomed}>
          <TableBoard onSelect={openSpace}>
            <div className="relative flex h-full flex-col items-center justify-evenly">
              <TopicHelp topic="tabuleiro" className="absolute! top-0 right-0 @max-[17.5rem]/tabuleiro:hidden" />
              <TurnPlate />
              <RouteStrip
                players={players}
                positions={positions}
                properties={game.properties}
                hasFestival={game.ruleset.festival}
                festival={game.festival}
                forSale={game.forSale}
                focus={positions[followId] ?? 0}
                onSelect={openSpace}
              />
              <TableDice size="clamp(1.7rem, 9cqw, 3.4rem)" />
              <MomentInSight panel={panel} />
            </div>
          </TableBoard>
        </BoardViewport>
      </section>

      {/* Painéis mais altos que este espaço crescem para cima, sobre o tabuleiro, sem empurrá-lo. Param antes dos saldos, que com mais de três pessoas ocupam duas fileiras. */}
      <section aria-label="Sua decisão" data-decisao tabIndex={-1} className="relative z-10 min-h-0 deitado:col-start-2 teclado:col-start-1">
        <div
          ref={panel}
          className={`absolute inset-x-0 bottom-0 flex min-h-full flex-col items-center justify-center gap-2 px-2.5 py-2 deitado:max-h-[calc(100dvh-3.5rem)] teclado:max-h-[var(--altura-visivel,100dvh)] ${
            game.order.length > 3 ? 'max-h-[calc(100dvh-10.5rem-env(safe-area-inset-bottom))]' : 'max-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))]'
          }`}
        >
          {isAsked && (
            <button type="button" className="botao botao-papel w-full max-w-md border-ouro" onClick={() => setSheet({ kind: 'ending' })}>
              <Flag className="size-5" aria-hidden="true" />
              Encerrar a partida? Responder
            </button>
          )}
          {offers > 0 && (
            <button type="button" className="botao botao-papel w-full max-w-md border-ouro" onClick={() => setSheet({ kind: 'offers' })}>
              <Handshake className="size-5" aria-hidden="true" />
              {offers === 1 ? 'Ver proposta recebida' : `Ver ${offers} propostas recebidas`}
            </button>
          )}
          <DeadlineNotice />
          <LessonGuide />
          {/* Em coluna, para o painel que não couber encolher e rolar por dentro, em vez de sair pelo topo da tela. */}
          <div className="relative flex min-h-0 w-full flex-col items-center justify-end">
            <ActionPanel
              onTrade={openTrade}
              onBuild={openBuild}
              onShowResult={showResult}
              onManage={hasManagementOptions(game, myId) ? () => setSheet({ kind: 'titles', task: 'all' }) : undefined}
            />
            <span key={`${game.phase}-${game.step}`} className="guarda-toque" aria-hidden="true" />
          </div>
        </div>
      </section>

      <nav
        aria-label="Consultas"
        className="z-20 flex border-t-2 border-mesa-linha bg-mesa-alta pb-[env(safe-area-inset-bottom)] deitado:col-start-2 deitado:rounded-tl-xl teclado:hidden"
      >
        {hasSeat && <NavButton icon={ScrollText} label="Títulos" onClick={() => setSheet({ kind: 'titles', task: 'all' })} />}
        {hasSeat && <NavButton icon={Handshake} label="Negociar" isKey badge={sent} disabled={!canTrade} onClick={() => openTrade()} />}
        <NavButton icon={History} label="Histórico" onClick={() => setSheet({ kind: 'history' })} />
        {canReact && <NavButton icon={SmilePlus} label="Reagir" onClick={() => setSheet({ kind: 'reactions' })} />}
        <NavButton
          icon={Menu}
          label="Menu"
          face={game.clock && <MiniClock timer={game.clock} />}
          onClick={() => setSheet({ kind: 'menu' })}
        />
        <NavButton
          icon={zoomed ? ZoomOut : ZoomIn}
          label={zoomed ? 'Reduzir' : 'Ampliar'}
          description={zoomed ? 'Ver o tabuleiro inteiro' : 'Ampliar o tabuleiro'}
          onClick={() => setZoomed(!zoomed)}
        />
        {document.fullscreenEnabled && (
          <NavButton icon={Expand} label="Tela cheia" className="hidden deitado:flex" onClick={toggleFullscreen} />
        )}
      </nav>

      {sheet?.kind === 'titles' && <ManageSheet initialTask={sheet.task} onSelect={openSpace} onClose={close} />}
      {sheet?.kind === 'reactions' && <ReactionPicker onClose={close} />}
      {sheet?.kind === 'history' && (
        <Modal title="Histórico" onClose={close} width="32rem" isTable>
          <HistoryPanel className="h-[65dvh] px-5 pt-2 pb-5" />
        </Modal>
      )}
      {sheet?.kind === 'offers' && (
        <Modal title="Propostas" onClose={close} width="28rem" isTable>
          <div className="px-4 pt-3 pb-5">
            <TradeOffers
              onCounter={(draft) => {
                close();
                openTrade(draft);
              }}
            />
          </div>
        </Modal>
      )}
      {sheet?.kind === 'ending' && (
        <Modal title="Encerrar a partida" onClose={close} width="28rem" isTable>
          <div className="px-4 pt-3 pb-5">
            <EndingNotice />
          </div>
        </Modal>
      )}
      {sheet?.kind === 'menu' && (
        <TableMenu onClose={close}>
          {!isAsked && <EndingNotice />}
          <Standing />
        </TableMenu>
      )}
    </main>
  );
}

/**
 * O painel da decisão cresce por cima do tabuleiro. Um aviso pela metade parece defeito: ou ele aparece inteiro, ou fica
 * só no histórico.
 */
function MomentInSight({ panel }: { panel: RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = box.current!;
    const over = panel.current!;
    const watcher = new ResizeObserver(() => {
      const [a, b] = [card.getBoundingClientRect(), over.getBoundingClientRect()];
      card.toggleAttribute('data-coberto', a.right > b.left && a.left < b.right && a.bottom > b.top + 1);
    });
    watcher.observe(card);
    watcher.observe(over);
    return () => watcher.disconnect();
  }, [panel]);
  return (
    <div ref={box} className="flex w-full justify-center empty:hidden data-coberto:invisible">
      <MomentCard />
    </div>
  );
}

/** Vale para qualquer janela, inclusive as abertas pela página: escritura, jogador e negociação. */
const isCovered = (): boolean => document.querySelector('dialog[open]') !== null;

/** Com uma janela aberta por cima, avisa que a mesa passou a esperar por esta pessoa. */
function useDecisionNotice(): void {
  const game = useGame();
  const myId = useMyId();
  const { auction } = game;
  const auctionId = auction && contenders(game).includes(myId) ? auction.propertyId : null;
  const isMine = actingPlayerId(game) === myId;
  useEffect(() => {
    // Só quando a situação muda; abrir uma janela durante a própria vez não é novidade.
    if (auctionId && isCovered()) toast(`Leilão aberto: ${getTitle(auctionId).name}. Feche esta janela para dar lances.`);
  }, [auctionId]);
  useEffect(() => {
    if (isMine && isCovered()) toast('Chegou a sua vez.');
  }, [isMine]);
}

interface NavButtonProps {
  icon: LucideIcon;
  label: string;
  /** Nome completo, quando o rótulo curto não basta para quem não vê a tela. */
  description?: string;
  onClick: () => void;
  disabled?: boolean;
  /** O que decide partidas e muita gente esquece que existe: o ícone ganha cor. Só ele: um botão inteiro dourado disputaria com a jogada. */
  isKey?: boolean;
  badge?: number;
  /** O que se vê no lugar do ícone. */
  face?: ReactNode;
  className?: string;
}

function NavButton({ icon: Icon, label, description, onClick, disabled = false, isKey = false, badge = 0, face, className = 'flex' }: NavButtonProps): ReactNode {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={description}
      className={`relative min-h-13 flex-1 flex-col items-center justify-center gap-0.5 text-[length:min(0.75rem,3.7vw)] font-bold active:bg-mesa-linha disabled:text-nevoa/60 ${className}`}
    >
      {face ?? (
        <Icon className={`size-5 ${isKey && !disabled ? 'text-ouro' : ''}`} aria-hidden="true" />
      )}
      {label}
      {badge > 0 && (
        <span className="absolute top-1 left-1/2 ml-2 grid size-4.5 place-items-center rounded-full bg-ouro text-[0.7rem] text-tinta">
          {badge}
          <span className="sr-only"> em aberto</span>
        </span>
      )}
    </button>
  );
}
