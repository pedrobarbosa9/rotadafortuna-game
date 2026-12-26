import { describe, expect, it } from 'vitest';
import { applyAction, findInvariantViolations } from '../src';
import { TestGame } from '../src/testing';
import { CASH, SALARY, expectRule } from './helpers';

const OPPORTUNITY = 15; // + 3 = casa 18
const SETBACK = 9; // + 3 = casa 12

/** "a" rola 1 + 2 a partir da casa informada e tira a carta escolhida. */
const draw = (game: TestGame, cardId: string, from: number): TestGame =>
  game.stackCard(cardId).place('a', from).roll('a', 1, 2);

describe('cartas de evento', () => {
  it('recebe do banco e manda a carta para o descarte', () => {
    const game = draw(new TestGame(), 'op-edital', OPPORTUNITY);
    expect(game.player('a').cash).toBe(CASH + 100_000);
    expect(game.state.decks.OPORTUNIDADE.discard).toEqual(['op-edital']);
    expect(game.state.decks.OPORTUNIDADE.draw).toHaveLength(15);
  });

  it('paga ao banco', () => {
    expect(draw(new TestGame(), 'co-embargo', SETBACK).player('a').cash).toBe(CASH - 80_000);
  });

  it('recebe de cada jogador', () => {
    const game = draw(new TestGame({ players: 4 }), 'op-bolao', OPPORTUNITY);
    expect(game.player('a').cash).toBe(CASH + 90_000);
    expect(game.player('d').cash).toBe(CASH - 30_000);
  });

  it('paga a cada jogador', () => {
    const game = draw(new TestGame({ players: 4 }), 'co-rodada', SETBACK);
    expect(game.player('a').cash).toBe(CASH - 45_000);
    expect(game.player('c').cash).toBe(CASH + 15_000);
  });

  it('cobrança de outro jogador sem saldo pausa o turno até ele resolver', () => {
    const game = draw(
      new TestGame({ players: 3 }).setCash('b', 10_000).give('b', 'saci'),
      'op-bolao',
      OPPORTUNITY,
    );
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    expect(game.state.debts[0]!.debtorId).toBe('b');
    expect(game.player('c').cash).toBe(CASH);
    game.act('b', { type: 'MORTGAGE', propertyId: 'saci' }).act('b', { type: 'PAY_DEBT' });
    expect(game.player('a').cash).toBe(CASH + 60_000);
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', currentPlayerId: 'a' });
  });

  it('com dois devedores na fila, cada um levanta só o seu', () => {
    const start = new TestGame({ players: 3 }).setCash('b', 10_000).give('b', 'saci').setCash('c', 10_000).give('c', 'iara');
    const game = draw(start, 'op-bolao', OPPORTUNITY).act('b', { type: 'RAISE_AND_PAY' });
    expect(game.state.debts.map(({ debtorId }) => debtorId)).toEqual(['c']);
    expect(game.property('iara').mortgaged).toBe(false);
    expectRule('WRONG_PHASE', () => game.act('b', { type: 'RAISE_AND_PAY' }));
    game.act('c', { type: 'RAISE_AND_PAY' });
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', currentPlayerId: 'a' });
  });

  it('falência de quem não está na vez não tira a vez do jogador atual', () => {
    const game = draw(new TestGame({ players: 3 }).setCash('b', 10_000), 'op-bolao', OPPORTUNITY);
    game.act('b', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.player('a').cash).toBe(CASH + 10_000 + 30_000);
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', currentPlayerId: 'a' });
    game.act('a', { type: 'END_TURN' });
    expect(game.state.currentPlayerId).toBe('c');
  });

  it('avança até o destino recebendo salário se passar pelo Início', () => {
    const game = draw(new TestGame(), 'op-roda-de-samba', OPPORTUNITY);
    expect(game.player('a')).toMatchObject({ position: 7, cash: CASH + SALARY });
    expect(game.state.pendingPurchase).toBe('rio-vermelho');
  });

  it('avança sem salário quando o destino está à frente', () => {
    const game = draw(new TestGame(), 'op-convite', OPPORTUNITY);
    expect(game.player('a')).toMatchObject({ position: 39, cash: CASH });
  });

  it('vai à próxima empresa e paga o aluguel com os dados da jogada', () => {
    const game = draw(new TestGame().give('b', 'iara'), 'op-visita-tecnica', OPPORTUNITY);
    expect(game.player('a').position).toBe(26);
    expect(game.player('b').cash).toBe(CASH + 3 * 3_100);
  });

  it('recua sem salário e resolve a nova casa', () => {
    const game = draw(new TestGame().give('b', 'barra'), 'co-desvio', SETBACK);
    expect(game.player('a')).toMatchObject({ position: 9, cash: CASH - 12_000 });
  });

  it('cobra reparos por casa e hotel', () => {
    const game = new TestGame().giveGroup('a', 'belem', 5).giveGroup('a', 'rio-sp', 2);
    draw(game, 'co-enchente', SETBACK);
    expect(game.player('a').cash).toBe(CASH - 2 * 100_000 - 4 * 25_000);
  });

  it('reparos sem construções não custam nada', () => {
    expect(draw(new TestGame(), 'co-fachada', SETBACK).player('a').cash).toBe(CASH);
  });

  it('manda para a detenção sem salário', () => {
    const game = draw(new TestGame(), 'co-mandado', 31);
    expect(game.player('a')).toMatchObject({ position: 10, jailed: true, cash: CASH });
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('carta guardável fica com o jogador e sai do baralho', () => {
    const game = draw(new TestGame(), 'op-habeas-corpus', OPPORTUNITY);
    expect(game.player('a').heldCards).toEqual(['op-habeas-corpus']);
    const { draw: pile, discard } = game.state.decks.OPORTUNIDADE;
    expect([...pile, ...discard]).not.toContain('op-habeas-corpus');
  });

  it('reembaralha o descarte quando o monte acaba', () => {
    const game = new TestGame().place('a', OPPORTUNITY);
    const deck = game.state.decks.OPORTUNIDADE;
    Object.assign(deck, { draw: [], discard: [...deck.draw] });
    // Os dois primeiros sorteios são os dados (1 e 2); os demais embaralham as 16 cartas.
    const picks = [0, 1];
    const { state, events } = applyAction(
      game.state,
      'a',
      { type: 'ROLL' },
      { rng: { int: () => picks.shift() ?? 0 }, now: 0 },
    );
    expect(events.some((event) => event.type === 'CARD_DRAWN')).toBe(true);
    expect(state.decks.OPORTUNIDADE.draw).toHaveLength(15);
    expect(findInvariantViolations(state)).toEqual([]);
  });
});
