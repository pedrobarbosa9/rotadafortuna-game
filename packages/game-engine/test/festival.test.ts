import type { GameAction, PropertyId } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import {
  FESTIVAL_RENT_MULTIPLIER,
  checkStartFestival,
  festivalPlaces,
  getPropertyActions,
  nextBotMove,
  rentFor,
  rollOutlook,
} from '../src';
import { Appraiser } from '../src/bot/worth';
import { BOARD, FREE_POSITION } from '../src/data/board';
import { TestGame, seededRng } from '../src/testing';
import { expectRule } from './helpers';

const table = (players = 2): TestGame => new TestGame({ players, rules: { festival: true } });
const start = (propertyId: PropertyId): GameAction => ({ type: 'START_FESTIVAL', propertyId });

/** Uma mesa em que a festa já corre em um título. */
const party = (propertyId: PropertyId, ownerId = 'b'): TestGame => {
  const game = table().give(ownerId, propertyId);
  game.state.festival = propertyId;
  return game;
};

/** Quem joga para na Praça Livre com 1 + 2. */
const atSquare = (game: TestGame): TestGame => game.place('a', FREE_POSITION - 3).roll('a', 1, 2);

describe('festa na Praça Livre', () => {
  it('a casa da praça é a que o mecanismo usa', () => expect(BOARD[FREE_POSITION]!.kind).toBe('FREE'));

  it('quem para na praça escolhe um título seu, que passa a cobrar o dobro', () => {
    const game = atSquare(table(3).give('a', 'pelourinho', 'savassi').give('b', 'barra'));
    expect(game.state.openFestival).toBe(true);
    expect(festivalPlaces(game.state, 'a')).toEqual(['pelourinho', 'savassi']);
    const usual = rentFor(game.state, 'savassi', 7);
    game.act('a', start('savassi'));
    expect(game.lastEvents).toEqual([expect.objectContaining({ type: 'PARTY_STARTED', playerId: 'a', propertyId: 'savassi' })]);
    expect(game.state).toMatchObject({ openFestival: false, festival: 'savassi' });
    expect(rentFor(game.state, 'savassi', 7)).toBe(FESTIVAL_RENT_MULTIPLIER * usual);
  });

  it('não muda de fase: dá para encerrar sem dar festa, e a escolha não fica para depois', () => {
    const game = atSquare(table().give('a', 'pelourinho'));
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    game.act('a', { type: 'END_TURN' });
    expect(game.state).toMatchObject({ openFestival: false, festival: null });
    expectRule('WRONG_PHASE', () => game.act('b', start('pelourinho')));
  });

  it('depois de uma dupla, vale até lançar de novo', () => {
    const game = table().give('a', 'pelourinho').place('a', FREE_POSITION - 4).roll('a', 2, 2);
    expect(game.state).toMatchObject({ openFestival: true, extraRoll: true });
    expect(getPropertyActions(game.state, 'a', 'pelourinho').startFestival.allowed).toBe(true);
    game.roll('a', 1, 2);
    expect(game.state.openFestival).toBe(false);
  });

  it('recusa título de outra pessoa, hipotecado, inexistente e uma segunda festa', () => {
    const game = atSquare(table().give('a', 'pelourinho', 'savassi').give('b', 'barra').mortgaged('savassi'));
    expectRule('NOT_OWNER', () => game.act('a', start('barra')));
    expectRule('NOT_OWNER', () => game.act('a', start('umarizal')));
    expectRule('MORTGAGED', () => game.act('a', start('savassi')));
    expectRule('UNKNOWN_PROPERTY', () => game.act('a', start('atlantida')));
    expectRule('WRONG_PHASE', () => game.act('b', start('barra')));
    game.act('a', start('pelourinho'));
    expectRule('WRONG_PHASE', () => game.act('a', start('pelourinho')));
  });

  it('sem título que cobre aluguel, a praça é só descanso', () => {
    expect(atSquare(table().give('b', 'barra')).state.openFestival).toBe(false);
    expect(atSquare(table().give('a', 'barra').mortgaged('barra')).state.openFestival).toBe(false);
  });

  it('se o prazo acaba durante a escolha, o turno passa sem festa', () => {
    const timed = new TestGame({ rules: { festival: true }, timeLimitMs: 3_600_000 }).give('a', 'pelourinho');
    const game = atSquare(timed).runOut();
    expect(game.state).toMatchObject({ openFestival: false, festival: null, currentPlayerId: 'b' });
  });

  it('se quem escolhia sai da partida, a escolha some, e o prazo acabado depois de uma dupla não a leva adiante', () => {
    const game = atSquare(table(3).give('a', 'pelourinho')).system({ type: 'ABANDON', playerId: 'a' });
    expect(game.state).toMatchObject({ openFestival: false, festival: null, currentPlayerId: 'b' });
    const double = new TestGame({ rules: { festival: true }, timeLimitMs: 3_600_000 }).give('a', 'pelourinho').place('a', FREE_POSITION - 4).roll('a', 2, 2);
    expect(double.state.openFestival).toBe(true);
    double.runOut(3, 4);
    expect(double.state.openFestival).toBe(false);
  });

  it('com a troca que leva o último título embora, não resta onde dar a festa, e o turno segue', () => {
    const game = atSquare(table().give('a', 'pelourinho').give('b', 'saci'));
    game.act('b', {
      type: 'PROPOSE_TRADE',
      toId: 'a',
      offer: { cash: 100_000, propertyIds: [], cardIds: [] },
      request: { cash: 0, propertyIds: ['pelourinho'], cardIds: [] },
      acknowledgeMortgages: false,
    });
    game.act('a', { type: 'ACCEPT_TRADE', tradeId: game.state.trades[0]!.id, acknowledgeMortgages: false });
    expect(festivalPlaces(game.state, 'a')).toEqual([]);
    game.act('a', { type: 'END_TURN' });
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('na mesa sem festa, parar na praça não oferece nada', () => {
    const game = atSquare(new TestGame().give('a', 'pelourinho'));
    expect(game.state).toMatchObject({ openFestival: false, festival: null });
    expect(checkStartFestival(game.state, 'a', 'pelourinho')?.code).toBe('WRONG_PHASE');
  });

  it('fica no título até alguém a levar para outro, e nunca há duas', () => {
    const game = atSquare(table().give('a', 'pelourinho').give('b', 'barra')).act('a', start('pelourinho'));
    for (let turn = 0; turn < 40; turn++) {
      game.state.phase = 'PROPERTY_MANAGEMENT';
      game.state.hasRolled = true;
      game.act(game.state.currentPlayerId, { type: 'END_TURN' });
    }
    expect(game.state.festival).toBe('pelourinho');
    game.place('b', 0);
    game.state.currentPlayerId = 'b';
    game.place('b', FREE_POSITION - 3).roll('b', 1, 2).act('b', start('barra'));
    expect(game.state.festival).toBe('barra');
  });

  it('quem já tem a festa pode mudá-la de título ou deixá-la onde está', () => {
    const game = atSquare(party('barra', 'a').give('a', 'pelourinho'));
    expect(festivalPlaces(game.state, 'a')).toEqual(['pelourinho']);
    expectRule('ALREADY_FESTIVE', () => game.act('a', start('barra')));
    game.act('a', { type: 'END_TURN' });
    expect(game.state.festival).toBe('barra');
    // Só com o título em festa, não há o que escolher.
    expect(atSquare(party('barra', 'a')).state.openFestival).toBe(false);
  });

  it('segue o título para um dono novo, e acaba se ele volta ao banco', () => {
    const game = party('barra').give('a', 'pelourinho');
    game.act('b', {
      type: 'PROPOSE_TRADE',
      toId: 'a',
      offer: { cash: 0, propertyIds: ['barra'], cardIds: [] },
      request: { cash: 0, propertyIds: ['pelourinho'], cardIds: [] },
      acknowledgeMortgages: false,
    });
    game.act('a', { type: 'ACCEPT_TRADE', tradeId: game.state.trades[0]!.id, acknowledgeMortgages: false });
    expect(game.state.festival).toBe('barra');

    const three = table(3).give('b', 'barra');
    three.state.festival = 'barra';
    three.system({ type: 'ABANDON', playerId: 'b' });
    expect(three.state.properties.barra!.ownerId).toBeNull();
    expect(three.state.festival).toBeNull();
  });

  it('dobra o aluguel vazio, com o grupo, construído e de empresa, e diz na cobrança que foi a festa', () => {
    const game = party('pelourinho');
    const usual = new TestGame().give('b', 'pelourinho');
    const same = () => expect(rentFor(game.state, 'pelourinho', 7)).toBe(FESTIVAL_RENT_MULTIPLIER * rentFor(usual.state, 'pelourinho', 7));
    same();
    for (const level of [0, 1, 4, 5]) {
      game.giveGroup('b', 'salvador', level);
      usual.giveGroup('b', 'salvador', level);
      same();
    }
    const rent = rentFor(game.state, 'pelourinho', 7);
    game.setCash('a', rent).place('a', 2).roll('a', 1, 2);
    expect(game.lastEvents).toContainEqual(expect.objectContaining({ type: 'MONEY', reason: 'RENT', amount: rent, inFestival: true }));
    expect(game.player('a').cash).toBe(0);

    const company = party('boitata');
    expect(rentFor(company.state, 'boitata', 7)).toBe(FESTIVAL_RENT_MULTIPLIER * rentFor(new TestGame().give('b', 'boitata').state, 'boitata', 7));
  });

  it('os outros terrenos do grupo cobram o de sempre, sem marca', () => {
    const game = party('barra').give('b', 'pelourinho').place('a', 2).roll('a', 1, 2);
    expect(game.lastEvents.find(({ type }) => type === 'MONEY')).not.toHaveProperty('inFestival');
  });

  it('hipotecar durante a festa deixa de cobrar, e a dívida que não coube no saldo guarda a marca', () => {
    expect(party('pelourinho').mortgaged('pelourinho').place('a', 2).roll('a', 1, 2).has('RENT_SKIPPED')).toBe(true);
    const broke = party('pelourinho').giveGroup('b', 'salvador', 5).give('a', 'cidade-velha').setCash('a', 0).place('a', 2).roll('a', 1, 2);
    expect(broke.state.debts[0]).toMatchObject({ reason: 'RENT', inFestival: true, awaitingDebtor: true });
  });

  it('o aviso de antes dos dados já conta com ela', () => {
    const usual = new TestGame().give('b', 'pelourinho').place('a', 0);
    expect(rollOutlook(party('pelourinho').place('a', 0).state, 'a').worst!.rent).toBe(2 * rollOutlook(usual.state, 'a').worst!.rent);
  });

  describe('bots', () => {
    it('dão a festa onde ela deve render mais, antes de encerrar', () => {
      const game = atSquare(table().give('a', 'cidade-velha').giveGroup('a', 'brasilia', 3).place('b', 30));
      const move = nextBotMove(game.state, seededRng(1), { isBot: () => true });
      expect(move).toMatchObject({ playerId: 'a', action: { type: 'START_FESTIVAL' } });
      const { propertyId } = move!.action as { propertyId: PropertyId };
      expect(['asa-sul', 'lago-sul']).toContain(propertyId);
    });

    it('não tiram a festa do próprio melhor título, mas a tiram de outra pessoa', () => {
      const mine = atSquare(table().give('a', 'cidade-velha').giveGroup('a', 'brasilia', 3).place('b', 30));
      const best = (nextBotMove(mine.state, seededRng(1), { isBot: () => true })!.action as { propertyId: PropertyId }).propertyId;
      mine.state.festival = best;
      expect(nextBotMove(mine.state, seededRng(1), { isBot: () => true })!.action.type).not.toBe('START_FESTIVAL');
      const theirs = atSquare(party('barra').give('a', 'cidade-velha'));
      expect(nextBotMove(theirs.state, seededRng(1), { isBot: () => true })!.action).toEqual(start('cidade-velha'));
    });

    it('o título em festa vale mais para eles, mas não como se ela não fosse acabar', () => {
      const worth = (game: TestGame): number => new Appraiser(game.state, null).worth(game.state, 'b');
      const bare = worth(table());
      const usual = worth(table().giveGroup('b', 'salvador', 3)) - bare;
      const game = table().giveGroup('b', 'salvador', 3);
      game.state.festival = 'pelourinho';
      const festive = worth(game) - bare;
      expect(festive).toBeGreaterThan(usual);
      expect(festive).toBeLessThan(usual * 1.5);
    });
  });
});
