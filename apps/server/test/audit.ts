import { findInvariantViolations } from '@rota/game-engine';
import type { GameEvent, GameState } from '@rota/shared';
import { openDatabase } from './testDatabase';

/**
 * Auditoria independente do banco. Refaz as contas só pelos eventos gravados, sem usar as regras,
 * e compara com o saldo e a posse que o estado diz ter. Vazio = tudo confere. Sem `gameId`, audita
 * todas as partidas do banco.
 */
export function auditDatabase(file: string, gameId?: string): string[] {
  const db = openDatabase(file, true);
  const problems: string[] = [];
  for (const row of db.all('SELECT id, version, state, phase FROM Game') as {
    id: string;
    version: number;
    state: string;
    phase: string;
  }[]) {
    if (gameId && row.id !== gameId) continue;
    const state = JSON.parse(row.state) as GameState;
    const events = (
      db.all('SELECT seq, payload FROM GameEvent WHERE gameId = ? ORDER BY seq', row.id) as {
        seq: number;
        payload: string;
      }[]
    ).map(({ seq, payload }) => ({ ...JSON.parse(payload), seq }) as GameEvent);

    if (state.version !== row.version || state.phase !== row.phase) problems.push('colunas divergem do estado');
    if (events.some((event, i) => event.seq !== i + 1)) problems.push('há buraco ou repetição na sequência');
    if (events.length !== state.eventSeq) problems.push(`eventos ${events.length}, estado diz ${state.eventSeq}`);
    problems.push(...findInvariantViolations(state));

    const cash = new Map<string, number>([['BANK', state.ruleset.economy.bankReserve]]);
    const move = (party: string, amount: number): void => void cash.set(party, (cash.get(party) ?? 0) + amount);
    const owner = new Map<string, string | null>();
    for (const event of events) {
      if (event.type === 'GAME_STARTED') {
        for (const id of event.order) {
          move(id, event.startingCash);
          move('BANK', -event.startingCash);
        }
      }
      if (event.type === 'MONEY') {
        move(event.from, -event.amount);
        move(event.to, event.amount);
        if (event.from !== 'BANK' && cash.get(event.from)! < 0) {
          problems.push(`saldo negativo no evento ${event.seq}`);
        }
      }
      if (event.type === 'TITLES_DEALT') {
        for (const id of event.propertyIds) {
          if (owner.get(id)) problems.push(`${id} sorteado duas vezes`);
          owner.set(id, event.playerId);
        }
      }
      if (event.type === 'PROPERTY_BOUGHT' || event.type === 'AUCTION_WON') {
        if (owner.get(event.propertyId)) problems.push(`${event.propertyId} vendido duas vezes`);
        owner.set(event.propertyId, event.playerId);
      }
      if (event.type === 'TRADE_ACCEPTED') {
        const { fromId, toId, offer, request } = event.trade;
        for (const id of offer.propertyIds) {
          if (owner.get(id) !== fromId) problems.push(`${id} negociado por quem não era dono`);
          owner.set(id, toId);
        }
        for (const id of request.propertyIds) {
          if (owner.get(id) !== toId) problems.push(`${id} negociado por quem não era dono`);
          owner.set(id, fromId);
        }
      }
      if (event.type === 'PLAYER_ELIMINATED') {
        for (const id of event.propertyIds) owner.set(id, event.creditorId === 'BANK' ? null : event.creditorId);
      }
    }
    for (const player of Object.values(state.players)) {
      if (cash.get(player.id) !== player.cash) {
        problems.push(`${player.name}: eventos somam ${cash.get(player.id)}, saldo é ${player.cash}`);
      }
    }
    if (cash.get('BANK')! + state.bank.issued !== state.bank.cash) problems.push('banco não confere com os eventos');
    for (const [id, { ownerId }] of Object.entries(state.properties)) {
      if ((owner.get(id) ?? null) !== ownerId) problems.push(`dono de ${id} não confere com os eventos`);
    }
  }
  db.close();
  return problems;
}
