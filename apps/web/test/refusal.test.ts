import type { GameAction, GameEvent, TradeSide } from '@rota/shared';
import { TestGame } from '@rota/game-engine/testing';
import { expect, it } from 'vitest';
import { asksTheSame, isSameOffer, lastRefusal } from '../src/features/trade/refusal';

const side = (cash = 0, ...propertyIds: string[]): TradeSide => ({ cash, propertyIds, cardIds: [] });

/** Uma mesa em que "a" propõe a "b", com o histórico como a página o guarda. */
function table() {
  const game = new TestGame({ players: 3 }).give('a', 'cidade-velha').give('b', 'umarizal', 'barra').roll('a', 4, 6);
  const history: GameEvent[] = [];
  const act = (playerId: string, action: GameAction): void => {
    game.act(playerId, action);
    history.push(...game.lastEvents);
  };
  return {
    game,
    history,
    act,
    propose: (cash: number, id = 'umarizal'): void => act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: side(cash), request: side(0, id), acknowledgeMortgages: true }),
    answer: (type: 'ACCEPT_TRADE' | 'DECLINE_TRADE'): void => {
      const tradeId = game.state.trades[0]!.id;
      act('b', type === 'ACCEPT_TRADE' ? { type, tradeId, acknowledgeMortgages: true } : { type, tradeId });
    },
    last: () => lastRefusal(history, game.state, 'a'),
  };
}

it('lembra a última proposta recusada, para quem a fez', () => {
  const { propose, answer, last, history, game } = table();
  propose(90_000);
  expect(last()).toBeNull();
  answer('DECLINE_TRADE');
  expect(last()).toMatchObject({ toId: 'b', offer: side(90_000), request: side(0, 'umarizal') });
  expect(lastRefusal(history, game.state, 'b')).toBeNull();
  propose(120_000);
  expect(last()).toBeNull();
  answer('DECLINE_TRADE');
  expect(last()).toMatchObject({ offer: side(120_000) });
});

it('esquece se uma proposta mais nova foi aceita ou retirada', () => {
  const accepted = table();
  accepted.propose(90_000);
  accepted.answer('DECLINE_TRADE');
  accepted.propose(50_000, 'barra');
  accepted.answer('ACCEPT_TRADE');
  expect(accepted.last()).toBeNull();
  const canceled = table();
  canceled.propose(90_000);
  canceled.answer('DECLINE_TRADE');
  canceled.propose(50_000);
  canceled.act('a', { type: 'CANCEL_TRADE', tradeId: canceled.game.state.trades[0]!.id });
  expect(canceled.last()).toBeNull();
});

it('esquece quando a troca já não pode ser feita, ou depois de 12 turnos', () => {
  const { propose, answer, last, game, history } = table();
  propose(90_000);
  answer('DECLINE_TRADE');
  const turn = (turnNumber: number): GameEvent => ({ type: 'TURN_STARTED', playerId: 'b', turn: turnNumber, seq: 900 + turnNumber, at: 0 });
  const after = (turns: number) => lastRefusal([...history, ...Array.from({ length: turns }, (_, i) => turn(i))], game.state, 'a');
  expect(after(11)).not.toBeNull();
  expect(after(12)).toBeNull();
  game.give('c', 'umarizal');
  expect(last()).toBeNull();
});

it('reconhece a mesma oferta e o mesmo pedido, em qualquer ordem', () => {
  const refusal = { id: 't', fromId: 'a', toId: 'b', offer: side(90_000, 'saci'), request: side(0, 'barra', 'umarizal'), mortgagedIds: [] };
  expect(isSameOffer(refusal, { toId: 'b', offer: side(90_000, 'saci'), request: side(0, 'umarizal', 'barra') })).toBe(true);
  expect(isSameOffer(refusal, { toId: 'b', offer: side(100_000, 'saci'), request: side(0, 'umarizal', 'barra') })).toBe(false);
  expect(isSameOffer(refusal, { toId: 'c', offer: side(90_000, 'saci'), request: side(0, 'umarizal', 'barra') })).toBe(false);
  expect(asksTheSame(refusal, 'b', side(0, 'umarizal', 'barra'))).toBe(true);
  expect(asksTheSame(refusal, 'b', side(0, 'umarizal'))).toBe(false);
  expect(asksTheSame(refusal, 'c', side(0, 'umarizal', 'barra'))).toBe(false);
  expect(asksTheSame(refusal, 'b', undefined)).toBe(false);
});
