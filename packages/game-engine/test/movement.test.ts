import { describe, expect, it } from 'vitest';
import { applyAction } from '../src';
import { TestGame, diceRng } from '../src/testing';
import { CASH, SALARY, expectRule } from './helpers';

describe('movimentação', () => {
  it('avança exatamente a soma dos dados', () => {
    const game = new TestGame().roll('a', 4, 3);
    expect(game.player('a').position).toBe(7);
    expect(game.state.dice).toEqual([4, 3]);
  });

  it('completa a volta e recebe o salário ao passar pelo Início', () => {
    const game = new TestGame().give('a', 'saci').place('a', 37).roll('a', 4, 3);
    expect(game.player('a').position).toBe(4);
    expect(game.player('a').cash).toBe(CASH + SALARY);
    expect(game.player('a').stats.laps).toBe(1);
  });

  it('recebe o salário uma única vez ao parar no Início', () => {
    const game = new TestGame().place('a', 33).roll('a', 4, 3);
    expect(game.player('a').position).toBe(0);
    expect(game.player('a').cash).toBe(CASH + SALARY);
    game.act('a', { type: 'END_TURN' }).roll('b', 4, 6).act('b', { type: 'END_TURN' }).roll('a', 1, 2);
    expect(game.player('a').cash).toBe(CASH + SALARY);
  });

  it('não recebe salário sem completar a volta', () => {
    expect(new TestGame().roll('a', 6, 4).player('a').cash).toBe(CASH);
  });

  it('vai direto para a detenção, sem salário e encerrando o turno', () => {
    const game = new TestGame().place('a', 23).roll('a', 4, 3);
    expect(game.player('a')).toMatchObject({ position: 10, jailed: true, cash: CASH });
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('permite vários peões na mesma casa', () => {
    const game = new TestGame().roll('a', 6, 4).act('a', { type: 'END_TURN' }).roll('b', 6, 4);
    expect(game.player('a').position).toBe(game.player('b').position);
  });
});

describe('duplas', () => {
  it('dão uma jogada extra, só depois de resolver a casa', () => {
    const game = new TestGame().roll('a', 2, 2);
    expect(game.state.phase).toBe('WAITING_FOR_PURCHASE_DECISION');
    expectRule('WRONG_PHASE', () => game.roll('a', 1, 2));
    game.act('a', { type: 'BUY' });
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: 'a' });
    game.roll('a', 1, 2);
    expect(game.player('a').position).toBe(7);
    game.act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    expectRule('WRONG_PHASE', () => game.roll('a', 1, 2));
  });

  it('não permitem encerrar o turno devendo a jogada extra', () => {
    const game = new TestGame().roll('a', 5, 5);
    expectRule('WRONG_PHASE', () => game.act('a', { type: 'END_TURN' }));
  });

  it('três seguidas levam à detenção sem mover nem pagar salário', () => {
    const game = new TestGame().place('a', 10).roll('a', 5, 5);
    expect(game.player('a').position).toBe(20);
    // A segunda dupla passaria por Vá para Detenção; mudamos a origem para isolar a contagem.
    game.place('a', 30).roll('a', 5, 5);
    expect(game.player('a')).toMatchObject({ position: 0, cash: CASH + SALARY });
    game.place('a', 35).roll('a', 5, 5);
    expect(game.player('a')).toMatchObject({ position: 10, jailed: true, cash: CASH + SALARY });
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('cair em Vá para Detenção com dupla não dá jogada extra', () => {
    const game = new TestGame().place('a', 20).roll('a', 5, 5);
    expect(game.player('a').jailed).toBe(true);
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('a contagem recomeça no turno seguinte', () => {
    const game = new TestGame().roll('a', 5, 5).roll('a', 4, 6).act('a', { type: 'END_TURN' });
    expect(game.state.doublesCount).toBe(0);
  });
});

describe('turnos', () => {
  it('recusam ação de quem não está na vez', () => {
    const game = new TestGame();
    expectRule('NOT_YOUR_TURN', () => game.roll('b', 1, 2));
    expectRule('NOT_PLAYER', () => game.roll('intruso', 1, 2));
  });

  it('seguem a ordem e voltam ao primeiro', () => {
    const game = new TestGame({ players: 3 });
    for (const id of ['a', 'b', 'c']) {
      expect(game.state.currentPlayerId).toBe(id);
      game.roll(id, 6, 4).act(id, { type: 'END_TURN' });
    }
    expect(game.state).toMatchObject({ currentPlayerId: 'a', turn: 4 });
  });

  it('não alteram o estado recebido, nem quando a ação é recusada', () => {
    const { state } = new TestGame();
    const snapshot = structuredClone(state);
    applyAction(state, 'a', { type: 'ROLL' }, { rng: diceRng(1, 2), now: 0 });
    expectRule('WRONG_PHASE', () => applyAction(state, 'a', { type: 'BUY' }, { rng: diceRng(), now: 0 }));
    expect(state).toEqual(snapshot);
  });

  it('avançam a versão a cada mudança e o passo só em ações de turno', () => {
    const game = new TestGame().give('a', 'urca').give('b', 'batel');
    const { version, step } = game.state;
    const side = (propertyId: string) => ({ cash: 0, propertyIds: [propertyId], cardIds: [] });
    game.act('b', {
      type: 'PROPOSE_TRADE',
      toId: 'a',
      offer: side('batel'),
      request: side('urca'),
      acknowledgeMortgages: false,
    });
    expect(game.state).toMatchObject({ version: version + 1, step });
    game.roll('a', 6, 4);
    expect(game.state).toMatchObject({ version: version + 2, step: step + 1 });
  });
});
