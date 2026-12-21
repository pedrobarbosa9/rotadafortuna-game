import { describe, expect, it } from 'vitest';
import { timeLeft } from '../src';
import { TestGame, type TestGameOptions } from '../src/testing';
import { CASH } from './helpers';

const HOUR = 3_600_000;
const LIMIT = 90_000;
const timed = (options: TestGameOptions = {}): TestGame => new TestGame({ timeLimitMs: HOUR, ...options });
const left = (game: TestGame): number => timeLeft(game.state.turnTimer!, game.now);

describe('prazo de cada decisão, no modo com tempo', () => {
  it('sem relógio de partida não há prazo', () => {
    const game = new TestGame();
    expect(game.state.turnTimer).toBeNull();
    game.now += 10 * LIMIT;
    expect(game.system({ type: 'TURN_TIMEOUT' }).state).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: 'a' });
  });

  it('dura 90 segundos e recomeça a cada decisão do turno', () => {
    const game = timed();
    expect(left(game)).toBe(LIMIT);
    game.now += 60_000;
    game.roll('a', 1, 2);
    expect(left(game)).toBe(LIMIT);
    game.now += 60_000;
    expect(game.act('a', { type: 'BUY' }).state.phase).toBe('PROPERTY_MANAGEMENT');
    expect(left(game)).toBe(LIMIT);
    game.now += LIMIT - 1;
    expect(game.system({ type: 'TURN_TIMEOUT' }).state.currentPlayerId).toBe('a');
    game.now += 1;
    expect(game.system({ type: 'TURN_TIMEOUT' }).state.currentPlayerId).toBe('b');
    expect(left(game)).toBe(LIMIT);
  });

  it('gestão e negociação não renovam: quem lidera não segura o relógio hipotecando um título por vez', () => {
    const game = timed().give('a', 'urca', 'saci').give('b', 'barra');
    const side = { cash: 0, propertyIds: [] as string[], cardIds: [] };
    game.now += 30_000;
    game.act('a', { type: 'MORTGAGE', propertyId: 'urca' });
    expect(left(game)).toBe(60_000);
    game.now += 30_000;
    game.act('a', { type: 'REDEEM', propertyId: 'urca' });
    game.act('a', {
      type: 'PROPOSE_TRADE',
      toId: 'b',
      offer: { ...side, propertyIds: ['saci'] },
      request: { ...side, propertyIds: ['barra'] },
      acknowledgeMortgages: false,
    });
    expect(left(game)).toBe(30_000);
    game.act('b', { type: 'ACCEPT_TRADE', tradeId: game.state.trades[0]!.id, acknowledgeMortgages: false });
    expect(left(game)).toBe(30_000);
  });

  it('para com o relógio da partida, e o tempo de ausência não conta', () => {
    const game = timed();
    game.now += 40_000;
    game.system({ type: 'SET_TIMERS', clockRunning: false, auctionRunning: false });
    game.now += HOUR / 2;
    expect(game.system({ type: 'TURN_TIMEOUT' }).state.currentPlayerId).toBe('a');
    game.system({ type: 'SET_TIMERS', clockRunning: true, auctionRunning: true });
    expect(left(game)).toBe(50_000);
  });

  it('no leilão ninguém tem prazo próprio, e quem recusou ganha um novo quando ele acaba', () => {
    const game = timed({ ruleset: 'leilao' }).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.state.turnTimer).toBeNull();
    game.now += 20_000;
    game.system({ type: 'AUCTION_TIMEOUT' });
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    expect(left(game)).toBe(LIMIT);
  });

  it('acaba junto com a partida', () => {
    const game = timed();
    game.now += HOUR;
    expect(game.system({ type: 'TIME_UP' }).state).toMatchObject({ phase: 'GAME_OVER', turnTimer: null });
  });
});

describe('turno concluído pelo jogo', () => {
  it('lança os dados, recusa a compra e passa a vez, sem gastar nada', () => {
    const game = timed().runOut(1, 2);
    expect(game.lastEvents[0]).toMatchObject({ type: 'TURN_TIMED_OUT', playerId: 'a' });
    expect(game.player('a')).toMatchObject({ position: 3, cash: CASH });
    expect(game.property('umarizal').ownerId).toBeNull();
    expect(game.state).toMatchObject({ currentPlayerId: 'b', phase: 'WAITING_FOR_ROLL' });
  });

  it('uma dupla ainda dá a jogada extra', () => {
    const game = timed().runOut(1, 1, 1, 2);
    expect(game.player('a').position).toBe(5);
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('com leilão, o título recusado vai a leilão e a mesa disputa', () => {
    const game = timed({ ruleset: 'leilao', players: 3 }).runOut(1, 2);
    expect(game.state).toMatchObject({ phase: 'AUCTION', currentPlayerId: 'a' });
  });

  it('depois de lançar, só encerra', () => {
    const game = timed().roll('a', 4, 6).runOut();
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('devendo, abre mão do menor número de títulos que cobre a dívida', () => {
    const game = timed({ players: 3 }).giveGroup('b', 'salvador', 5).setCash('a', 0).give('a', 'lago-sul', 'asa-sul', 'urca', 'vila-madalena');
    game.roll('a', 3, 4);
    // Deve 500 mil. Lago Sul (210), Asa Sul (190) e o mais barato que cobre o resto: a Vila Madalena (170).
    game.runOut();
    expect(['lago-sul', 'asa-sul', 'vila-madalena', 'urca'].map((id) => game.property(id).mortgaged)).toEqual([true, true, true, false]);
    expect(game.player('a')).toMatchObject({ status: 'ACTIVE', cash: 570_000 - 500_000 });
    expect(game.player('b').cash).toBe(CASH + 500_000);
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('vende construções só depois de hipotecar o que dá', () => {
    const game = timed().giveGroup('a', 'belem', 2).give('a', 'saci').setCash('a', 0).place('a', 35).roll('a', 1, 2).runOut();
    expect(game.property('saci').mortgaged).toBe(true);
    expect([game.property('cidade-velha').level, game.property('umarizal').level].sort()).toEqual([1, 1]);
    expect(game.player('a').cash).toBe(80_000 + 2 * 25_000 - 120_000);
  });

  it('sem casas no banco para trocar por hotéis, vende o grupo', () => {
    const game = timed().giveGroup('a', 'belem', 5).setCash('a', 0);
    for (const group of ['rio-sp', 'brasilia', 'salvador', 'recife-olinda']) game.giveGroup('b', group, 4);
    game.giveGroup('b', 'belo-horizonte', 3).setLevel('santa-tereza', 2).place('a', 35).roll('a', 1, 2).runOut();
    expect(game.property('umarizal').level).toBe(0);
    expect(game.player('a').cash).toBe(250_000 - 120_000);
  });

  it('quem não pagaria nem vendendo tudo vai à falência com o credor', () => {
    const game = timed({ players: 3 }).giveGroup('b', 'salvador', 5).setCash('a', 10_000).give('a', 'saci').roll('a', 3, 4).runOut();
    expect(game.player('a').status).toBe('BANKRUPT');
    expect(game.property('saci').ownerId).toBe('b');
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('dívida de quem não está na vez: resolve só a dela, e o turno continua com quem jogava', () => {
    const game = timed({ players: 3 }).setCash('b', 0).give('b', 'saci').stackCard('op-bolao').place('a', 15).roll('a', 1, 2);
    expect(game.state.debts[0]!.debtorId).toBe('b');
    game.runOut();
    expect(game.lastEvents[0]).toMatchObject({ type: 'TURN_TIMED_OUT', playerId: 'b' });
    expect(game.property('saci').mortgaged).toBe(true);
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', currentPlayerId: 'a' });
    expect(left(game)).toBe(LIMIT);
  });

  it('na detenção tenta a dupla; esgotadas as tentativas, usa a carta de saída ou paga a fiança', () => {
    expect(timed().jail('a').runOut(1, 2).player('a')).toMatchObject({ jailed: true, jailAttempts: 1 });

    const withCard = timed().jail('a', 3).holdCard('a', 'op-habeas-corpus').runOut(4, 6);
    expect(withCard.player('a')).toMatchObject({ jailed: false, position: 20, cash: CASH, heldCards: [] });

    const withCash = timed().jail('a', 3).runOut(4, 6);
    expect(withCash.player('a')).toMatchObject({ jailed: false, position: 20, cash: CASH - 50_000 });
  });

  it('um clique que chega depois do prazo vale para outro passo, e é recusado', () => {
    const game = timed();
    const { step } = game.state;
    game.runOut(4, 6);
    expect(game.state.step).toBe(step + 1);
  });
});
