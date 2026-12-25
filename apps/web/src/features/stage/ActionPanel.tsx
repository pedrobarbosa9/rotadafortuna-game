import { actingPlayerId } from '@rota/game-engine';
import type { BoardSpace } from '@rota/shared';
import { useGame, useIsReplay, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { ReplayControls } from '../replay/ReplayControls';
import type { TradeDraft } from '../trade/TradeBuilder';
import { AuctionPanel } from './AuctionPanel';
import { CardReveal } from './CardReveal';
import { DebtPanel } from './DebtPanel';
import { EndTurnPanel, JailPanel, PurchasePanel, RollPanel } from './TurnPanels';
import { WaitingPanel } from './WaitingPanel';

interface ActionPanelProps {
  onTrade: (draft?: TradeDraft) => void;
  onSelect: (space: BoardSpace) => void;
  onShowResult: () => void;
  /** Abre a gestão de títulos. Só em telas em que ela não está sempre visível. */
  onManage?: () => void;
}

/** A decisão do momento. Aparece uma por vez, e só quando a animação anterior terminou. */
export function ActionPanel({ onTrade, onSelect, onShowResult, onManage }: ActionPanelProps) {
  const game = useGame();
  const myId = useMyId();
  const busy = useClient((state) => state.scene.busy);
  const card = useClient((state) => state.scene.card);

  const isReplay = useIsReplay();

  if (isReplay) {
    return (
      <div className="flex w-full flex-col items-center gap-2">
        {card && <CardReveal {...card} />}
        <ReplayControls />
      </div>
    );
  }
  if (card) return <CardReveal {...card} />;
  if (game.phase === 'GAME_OVER') {
    return (
      <button type="button" className="botao botao-ouro" onClick={onShowResult}>
        Ver resultado
      </button>
    );
  }
  // Uma negociação pode animar no meio de uma decisão; o painel continua, só que travado.
  if (game.phase === 'AUCTION') return <AuctionPanel />;
  if (actingPlayerId(game) !== myId) return <WaitingPanel busy={busy} />;

  switch (game.phase) {
    case 'DEBT_RESOLUTION':
      return <DebtPanel onTrade={() => onTrade()} />;
    case 'WAITING_FOR_PURCHASE_DECISION':
      return <PurchasePanel onManage={onManage} />;
    case 'JAIL_DECISION':
      return <JailPanel onManage={onManage} />;
    case 'PROPERTY_MANAGEMENT':
      return <EndTurnPanel onManage={onManage} onTrade={onTrade} onSelect={onSelect} />;
    default:
      return <RollPanel onManage={onManage} />;
  }
}
