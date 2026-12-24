import { TestGame } from '@rota/game-engine/testing';
import { BRAND } from '@rota/shared';
import { expect, it } from 'vitest';
import { tabTitle } from '../src/features/table/tabTitle';

const EMPTY = { cash: 0, propertyIds: [] as string[], cardIds: [] };
/** O título de cada pessoa, sem o nome do jogo. */
const titles = (game: TestGame): string[] =>
  game.state.order.map((id) => tabTitle(game.state, id).replace(BRAND.name, '').trim());

it('chama só quem precisa decidir', () => {
  const game = new TestGame({ players: 3 });
  expect(tabTitle(game.state, 'b')).toBe(BRAND.name);
  expect(titles(game)).toEqual(['Sua vez!', '', '']);
  // Uma carta pode deixar outra pessoa devendo no meio do turno.
  game.setCash('b', 0).give('b', 'saci').stackCard('op-bolao').place('a', 15).roll('a', 1, 2);
  expect(titles(game)).toEqual(['', 'Sua vez!', '']);
});

it('no leilão, chama quem ainda pode dar um lance e não fez o maior', () => {
  const game = new TestGame({ players: 4, rules: { auctionOnDecline: true } }).setCash('d', 0).roll('a', 1, 2);
  game.act('a', { type: 'DECLINE_PURCHASE' });
  expect(titles(game)).toEqual(['Leilão!', 'Leilão!', 'Leilão!', '']);
  game.act('b', { type: 'BID', amount: 50_000 });
  expect(titles(game)).toEqual(['Leilão!', '', 'Leilão!', '']);
  game.act('c', { type: 'BID', amount: 100_000 }).act('a', { type: 'PASS_BID' });
  expect(titles(game)).toEqual(['', 'Leilão!', '', '']);
});

it('avisa a proposta a quem a recebeu, e a vez vem antes dela', () => {
  const game = new TestGame({ players: 3 }).give('a', 'saci').give('b', 'barra');
  const propose = (fromId: string, toId: string, mine: string, theirs: string): void =>
    void game.act(fromId, {
      type: 'PROPOSE_TRADE',
      toId,
      offer: { ...EMPTY, propertyIds: [mine] },
      request: { ...EMPTY, propertyIds: [theirs] },
      acknowledgeMortgages: false,
    });
  propose('a', 'b', 'saci', 'barra');
  expect(titles(game)).toEqual(['Sua vez!', 'Proposta para você!', '']);
  propose('b', 'a', 'barra', 'saci');
  expect(titles(game)).toEqual(['Sua vez!', 'Proposta para você!', '']);
  game.act('b', { type: 'DECLINE_TRADE', tradeId: game.state.trades[0]!.id });
  expect(titles(game)).toEqual(['Sua vez!', '', '']);
});

it('avisa a proposta de encerrar a quem ainda não respondeu', () => {
  const game = new TestGame({ players: 4 }).act('d', { type: 'PROPOSE_END' });
  expect(titles(game)).toEqual(['Sua vez!', 'Proposta para você!', 'Proposta para você!', '']);
  game.act('b', { type: 'ANSWER_END', proposalId: game.state.ending!.id, agrees: true }).system({ type: 'ABANDON', playerId: 'c' });
  expect(titles(game)).toEqual(['Sua vez!', '', '', '']);
});
