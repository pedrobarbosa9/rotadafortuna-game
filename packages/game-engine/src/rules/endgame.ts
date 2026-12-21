import type { GameOverReason, GameView, Standing } from '@rota/shared';
import type { Draft } from '../core/draft';
import { buildingTotals, getPlayer, netWorth, propertiesOf } from '../core/selectors';
import { getTitle } from '../data/titles';

function summarize(state: GameView, playerId: string): Omit<Standing, 'place'> {
  const titles = propertiesOf(state, playerId).map(getTitle);
  return {
    playerId,
    netWorth: netWorth(state, playerId),
    cash: getPlayer(state, playerId).cash,
    lands: titles.filter((title) => title.kind === 'LAND').length,
    companies: titles.filter((title) => title.kind === 'COMPANY').length,
    ...buildingTotals(state, playerId),
  };
}

/**
 * Classificação: ativos à frente dos eliminados. Entre ativos, maior patrimônio, depois mais
 * dinheiro, mais títulos e, por fim, quem joga depois na ordem (teve menos turnos).
 * Entre eliminados, quem resistiu mais tempo.
 */
export function rankPlayers(state: GameView): Standing[] {
  const survival = (id: string): number => getPlayer(state, id).eliminationOrder ?? Number.MAX_SAFE_INTEGER;
  return state.order
    .map((id) => summarize(state, id))
    .sort(
      (a, b) =>
        survival(b.playerId) - survival(a.playerId) ||
        b.netWorth - a.netWorth ||
        b.cash - a.cash ||
        b.lands + b.companies - (a.lands + a.companies) ||
        state.order.indexOf(b.playerId) - state.order.indexOf(a.playerId),
    )
    .map((summary, index) => ({ ...summary, place: index + 1 }));
}

export function finishGame(draft: Draft, reason: GameOverReason): void {
  const { state } = draft;
  state.pendingPurchase = null;
  state.auction = null;
  state.trades = [];
  state.debts = [];
  state.clock = null;
  state.turnTimer = null;
  state.endedAt = draft.now;
  state.phase = 'GAME_OVER';
  const standings = rankPlayers(state);
  state.result = { winnerId: standings[0]!.playerId, reason, standings };
  draft.emit({ type: 'GAME_OVER', result: state.result });
}

/** Fim do tempo: dívidas em aberto são pagas até onde o saldo alcança, e só então se classifica. */
export function finishByTime(draft: Draft): void {
  for (const debt of draft.state.debts) {
    const available = Math.min(getPlayer(draft.state, debt.debtorId).cash, debt.amount);
    draft.transfer(debt.debtorId, debt.creditorId, available, debt.reason, debt.propertyId);
  }
  finishGame(draft, 'TIME_UP');
}
