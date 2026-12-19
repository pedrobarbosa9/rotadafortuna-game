import { describe, expect, it } from 'vitest';
import { getTurnActions } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

const BAIL = 50_000;

/** "b" joga e passa a vez parando só de visita na detenção. */
const passB = (game: TestGame): TestGame => game.place('b', 0).roll('b', 6, 4).act('b', { type: 'END_TURN' });

describe('detenção', () => {
  it('quem cai na casa normalmente está só visitando', () => {
    const game = new TestGame().roll('a', 6, 4);
    expect(game.player('a')).toMatchObject({ position: 10, jailed: false });
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
  });

  it('paga a fiança e então joga normalmente', () => {
    const game = new TestGame().jail('a').act('a', { type: 'PAY_BAIL' });
    expect(game.player('a')).toMatchObject({ jailed: false, cash: CASH - BAIL });
    expect(game.state.phase).toBe('WAITING_FOR_ROLL');
    expect(game.roll('a', 6, 4).player('a').position).toBe(20);
  });

  it('sai com dupla, anda a soma e não ganha jogada extra', () => {
    const game = new TestGame().jail('a').roll('a', 5, 5);
    expect(game.player('a')).toMatchObject({ jailed: false, position: 20, cash: CASH });
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    expectRule('WRONG_PHASE', () => game.roll('a', 1, 2));
  });

  it('sem dupla permanece detido e conta a tentativa', () => {
    const game = new TestGame().jail('a').roll('a', 5, 4);
    expect(game.player('a')).toMatchObject({ jailed: true, position: 10, jailAttempts: 1 });
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    expectRule('WRONG_PHASE', () => game.roll('a', 5, 5));
  });

  it('após três falhas exige a fiança no turno seguinte e só então anda', () => {
    const game = new TestGame().jail('a');
    for (let attempt = 1; attempt <= 3; attempt++) {
      game.roll('a', 1, 2).act('a', { type: 'END_TURN' });
      passB(game);
    }
    expect(game.player('a')).toMatchObject({ jailed: true, jailAttempts: 3 });
    expect(getTurnActions(game.state, 'a').roll.allowed).toBe(false);
    expectRule('BAIL_REQUIRED', () => game.roll('a', 5, 5));
    game.act('a', { type: 'PAY_BAIL' }).roll('a', 6, 4);
    expect(game.player('a')).toMatchObject({ jailed: false, position: 20, cash: CASH - BAIL });
  });

  it('fiança obrigatória sem saldo vira dívida, e quitá-la liberta', () => {
    const game = new TestGame().jail('a', 3).setCash('a', 0).give('a', 'urca').act('a', { type: 'PAY_BAIL' });
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    game.act('a', { type: 'MORTGAGE', propertyId: 'urca' }).act('a', { type: 'PAY_DEBT' });
    expect(game.player('a').jailed).toBe(false);
    expect(game.state.phase).toBe('WAITING_FOR_ROLL');
  });

  it('fiança voluntária exige saldo', () => {
    const game = new TestGame().jail('a').setCash('a', 49_999);
    expectRule('INSUFFICIENT_FUNDS', () => game.act('a', { type: 'PAY_BAIL' }));
  });

  it('usa a carta de saída, que volta ao descarte', () => {
    const game = new TestGame().jail('a').holdCard('a', 'op-habeas-corpus').act('a', { type: 'USE_JAIL_PASS' });
    expect(game.player('a')).toMatchObject({ jailed: false, cash: CASH, heldCards: [] });
    expect(game.state.decks.OPORTUNIDADE.discard).toEqual(['op-habeas-corpus']);
    expect(game.state.phase).toBe('WAITING_FOR_ROLL');
  });

  it('recusa carta que o jogador não tem', () => {
    expectRule('NO_CARD', () => new TestGame().jail('a').act('a', { type: 'USE_JAIL_PASS' }));
  });

  it('detido ainda hipoteca e negocia', () => {
    const game = new TestGame().jail('a').give('a', 'urca').act('a', { type: 'MORTGAGE', propertyId: 'urca' });
    expect(getTurnActions(game.state, 'a').trade.allowed).toBe(true);
    expect(game.player('a').jailed).toBe(true);
  });

  it('fiança não vale para quem não está detido', () => {
    expectRule('WRONG_PHASE', () => new TestGame().act('a', { type: 'PAY_BAIL' }));
  });
});
