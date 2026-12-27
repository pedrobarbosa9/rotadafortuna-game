import type { GameOverReason, GameView, PlayerId, Standing } from '@rota/shared';
import type { Draft } from '../core/draft';
import { buildingTotals, getPlayer, netWorth, propertiesOf } from '../core/selectors';
import { getTitle } from '../data/titles';
import { workOffAllDebts } from './liquidation';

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
 * Entre eliminados, quem resistiu mais tempo. Quem chegou primeiro à meta vem antes de todos, mesmo que alguém
 * tenha passado dela nesse meio-tempo.
 */
export function rankPlayers(state: GameView, firstToGoal: PlayerId | null = null): Standing[] {
  const survival = (id: string): number => getPlayer(state, id).eliminationOrder ?? Number.MAX_SAFE_INTEGER;
  return state.order
    .map((id) => summarize(state, id))
    .sort(
      (a, b) =>
        Number(b.playerId === firstToGoal) - Number(a.playerId === firstToGoal) ||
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
  state.openVisit = null;
  state.openFestival = false;
  state.auction = null;
  state.trades = [];
  state.debts = [];
  state.ending = null;
  state.clock = null;
  state.turnTimer = null;
  state.endedAt = draft.now;
  state.phase = 'GAME_OVER';
  const standings = rankPlayers(state, reason === 'GOAL' ? state.currentPlayerId : null);
  state.result = { winnerId: standings[0]!.playerId, reason, standings };
  draft.emit({ type: 'GAME_OVER', result: state.result });
}

/**
 * Fim com mais de uma pessoa em jogo: as dívidas em aberto são quitadas como quando o prazo da decisão acaba, e só
 * então se classifica. Se valesse só o saldo em caixa, quem deve ganharia mais esperando o fim do que pagando.
 */
export function finishByCount(draft: Draft, reason: 'TIME_UP' | 'AGREEMENT'): void {
  workOffAllDebts(draft);
  finishGame(draft, reason);
}
