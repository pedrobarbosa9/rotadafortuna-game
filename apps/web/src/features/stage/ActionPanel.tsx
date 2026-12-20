import { actingPlayerId } from '@rota/game-engine';
import { useGame, useMyId } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { AuctionPanel } from './AuctionPanel';
import { CardReveal } from './CardReveal';
import { DebtPanel } from './DebtPanel';
import { EndTurnPanel, JailPanel, PurchasePanel, RollPanel } from './TurnPanels';
import { WaitingPanel } from './WaitingPanel';

interface ActionPanelProps {
  onTrade: () => void;
  onShowResult: () => void;
  /** Abre a gestão de títulos. Só em telas em que ela não está sempre visível. */
  onManage?: () => void;
}

/** A decisão do momento. Aparece uma por vez, e só quando a animação anterior terminou. */
export function ActionPanel({ onTrade, onShowResult, onManage }: ActionPanelProps) {
  const game = useGame();
  const myId = useMyId();
  const busy = useClient((state) => state.scene.busy);
  const card = useClient((state) => state.scene.card);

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
  if (actingPlayerId(game) !== myId) return busy ? null : <WaitingPanel />;

  switch (game.phase) {
    case 'DEBT_RESOLUTION':
      return <DebtPanel onTrade={onTrade} />;
    case 'WAITING_FOR_PURCHASE_DECISION':
      return <PurchasePanel onManage={onManage} />;
    case 'JAIL_DECISION':
      return <JailPanel onManage={onManage} />;
    case 'PROPERTY_MANAGEMENT':
      return <EndTurnPanel onManage={onManage} />;
    default:
      return <RollPanel onManage={onManage} />;
  }
}
