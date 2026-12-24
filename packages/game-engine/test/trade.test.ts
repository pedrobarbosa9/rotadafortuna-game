import type { GameAction, TradeSide } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { getTurnActions, groupsCompletedByTrade } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

type Side = Partial<TradeSide>;
const side = (partial: Side): TradeSide => ({ cash: 0, propertyIds: [], cardIds: [], ...partial });

const propose = (offer: Side, request: Side, { toId = 'b', aware = false } = {}): GameAction => ({
  type: 'PROPOSE_TRADE',
  toId,
  offer: side(offer),
  request: side(request),
  acknowledgeMortgages: aware,
});
const accept = (aware = false, tradeId = 't1'): GameAction => ({
  type: 'ACCEPT_TRADE',
  tradeId,
  acknowledgeMortgages: aware,
});

describe('aviso de grupo completo', () => {
  const terms = (offer: Side, request: Side) => ({ fromId: 'a', toId: 'b', offer: side(offer), request: side(request) });
  const game = new TestGame({ players: 3 }).give('a', 'cidade-velha', 'urca').give('b', 'umarizal', 'vila-madalena', 'saci').give('c', 'barra');

  it('diz quem completa o quê, dos dois lados', () => {
    expect(groupsCompletedByTrade(game.state, terms({ cash: 1 }, { propertyIds: ['umarizal'] }))).toEqual([{ playerId: 'a', groupId: 'belem' }]);
    expect(groupsCompletedByTrade(game.state, terms({ propertyIds: ['urca'] }, { propertyIds: ['umarizal'] }))).toEqual([
      { playerId: 'a', groupId: 'belem' },
      { playerId: 'b', groupId: 'rio-sp' },
    ]);
  });

  it('não avisa quando a mesma troca desfaz o par, quando nada se completa nem do que já estava completo', () => {
    expect(groupsCompletedByTrade(game.state, terms({ propertyIds: ['cidade-velha'] }, { propertyIds: ['vila-madalena'] }))).toEqual([
      { playerId: 'a', groupId: 'rio-sp' },
      { playerId: 'b', groupId: 'belem' },
    ]);
    expect(groupsCompletedByTrade(game.state, terms({ propertyIds: ['cidade-velha', 'urca'] }, { propertyIds: ['umarizal', 'vila-madalena'] }))).toEqual([]);
    expect(groupsCompletedByTrade(game.state, terms({ cash: 1 }, { propertyIds: ['saci'] }))).toEqual([]);
    const complete = new TestGame().giveGroup('a', 'belem').give('b', 'saci');
    expect(groupsCompletedByTrade(complete.state, terms({ cash: 1 }, { propertyIds: ['saci'] }))).toEqual([]);
  });
});

describe('negociação', () => {
  it('só transfere depois do aceite, e transfere tudo de uma vez', () => {
    const game = new TestGame().give('a', 'urca').give('b', 'saci').holdCard('b', 'co-advogada');
    game.act('a', propose({ cash: 50_000, propertyIds: ['urca'] }, { propertyIds: ['saci'], cardIds: ['co-advogada'] }));
    expect(game.property('urca').ownerId).toBe('a');
    expect(game.player('a').cash).toBe(CASH);

    game.act('b', accept());
    expect(game.property('urca').ownerId).toBe('b');
    expect(game.property('saci').ownerId).toBe('a');
    expect(game.player('a')).toMatchObject({ cash: CASH - 50_000, heldCards: ['co-advogada'] });
    expect(game.player('b')).toMatchObject({ cash: CASH + 50_000, heldCards: [] });
    expect(game.state.trades).toEqual([]);
  });

  it('acontece fora da vez e não altera a fase do turno', () => {
    const game = new TestGame({ players: 3 }).give('b', 'saci').give('c', 'urca');
    game.act('c', propose({ propertyIds: ['urca'] }, { propertyIds: ['saci'] })).act('b', accept());
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: 'a' });
    expect(game.property('urca').ownerId).toBe('b');
  });

  it('pode ser recusada pelo destinatário ou cancelada pelo proponente', () => {
    const game = new TestGame().give('a', 'urca');
    const offer = propose({ propertyIds: ['urca'] }, { cash: 10_000 });
    game.act('a', offer);
    expectRule('INVALID_TRADE', () => game.act('b', { type: 'CANCEL_TRADE', tradeId: 't1' }));
    expectRule('INVALID_TRADE', () => game.act('a', accept()));
    game.act('b', { type: 'DECLINE_TRADE', tradeId: 't1' });
    expectRule('INVALID_TRADE', () => game.act('b', accept()));
    game.act('a', offer).act('a', { type: 'CANCEL_TRADE', tradeId: 't2' });
    expect(game.state.trades).toEqual([]);
  });

  it('recusa doação, empréstimo e troca de dinheiro por dinheiro', () => {
    const game = new TestGame().give('a', 'urca');
    expectRule('INVALID_TRADE', () => game.act('a', propose({ propertyIds: ['urca'] }, {})));
    expectRule('INVALID_TRADE', () => game.act('a', propose({ cash: 100_000 }, {})));
    expectRule('INVALID_TRADE', () => game.act('a', propose({ cash: 100_000 }, { cash: 110_000 })));
  });

  it('recusa bens que não pertencem a quem os oferece', () => {
    const game = new TestGame().give('a', 'urca');
    const bad: GameAction[] = [
      propose({ propertyIds: ['saci'] }, { cash: 1 }),
      propose({ propertyIds: ['urca'] }, { propertyIds: ['saci'] }),
      propose({ cardIds: ['co-advogada'] }, { cash: 1 }),
      propose({ propertyIds: ['urca', 'urca'] }, { cash: 1 }),
      propose({ propertyIds: ['inexistente'] }, { cash: 1 }),
      propose({ propertyIds: ['urca'] }, { cash: CASH + 1 }),
      propose({ propertyIds: ['urca'] }, { cash: 1 }, { toId: 'a' }),
    ];
    for (const action of bad) expectRule('INVALID_TRADE', () => game.act('a', action));
  });

  it('recusa terrenos de grupo com construções', () => {
    const game = new TestGame().giveGroup('a', 'belem').setLevel('umarizal', 1);
    expectRule('INVALID_TRADE', () => game.act('a', propose({ propertyIds: ['cidade-velha'] }, { cash: 1 })));
  });

  it('cai sozinha quando o título muda de situação antes do aceite', () => {
    const game = new TestGame().give('a', 'urca').act('a', propose({ propertyIds: ['urca'] }, { cash: 300_000 }));
    game.act('a', { type: 'MORTGAGE', propertyId: 'urca' });
    expect(game.has('TRADE_CLOSED')).toBe(true);
    expectRule('INVALID_TRADE', () => game.act('b', accept()));
  });

  it('cai sozinha quando falta saldo', () => {
    const game = new TestGame({ players: 3 }).give('a', 'urca').give('c', 'rio-vermelho').setCash('b', 305_000);
    game.act('a', propose({ propertyIds: ['urca'] }, { cash: 300_000 }));
    game.roll('a', 6, 4).act('a', { type: 'END_TURN' }).roll('b', 3, 4);
    expect(game.player('b').cash).toBe(295_000);
    expect(game.state.trades).toEqual([]);
  });

  it('título hipotecado exige ciência do comprador, cobra taxa e continua hipotecado', () => {
    const game = new TestGame().give('a', 'urca').mortgaged('urca');
    game.act('a', propose({ propertyIds: ['urca'] }, { cash: 100_000 }));
    expectRule('NEEDS_ACKNOWLEDGEMENT', () => game.act('b', accept(false)));
    expect(game.player('b').cash).toBe(CASH);
    game.act('b', accept(true));
    expect(game.property('urca')).toMatchObject({ ownerId: 'b', mortgaged: true });
    expect(game.player('b').cash).toBe(CASH - 100_000 - 18_000);
    expect(game.player('a').cash).toBe(CASH + 100_000);
  });

  it('quem pede um título hipotecado também precisa declarar ciência', () => {
    const game = new TestGame().give('b', 'urca').mortgaged('urca');
    const request = { propertyIds: ['urca'] };
    expectRule('NEEDS_ACKNOWLEDGEMENT', () => game.act('a', propose({ cash: 100_000 }, request)));
    game.act('a', propose({ cash: 100_000 }, request, { aware: true })).act('b', accept());
    expect(game.player('a').cash).toBe(CASH - 118_000);
  });

  it('considera a taxa ao validar o saldo', () => {
    const game = new TestGame().give('a', 'urca').mortgaged('urca').setCash('b', 110_000);
    expectRule('INVALID_TRADE', () => game.act('a', propose({ propertyIds: ['urca'] }, { cash: 100_000 })));
  });

  it('limita propostas abertas por jogador', () => {
    const game = new TestGame().give('a', 'urca');
    const offer = propose({ propertyIds: ['urca'] }, { cash: 10_000 });
    game.act('a', offer).act('a', offer).act('a', offer);
    expect(getTurnActions(game.state, 'a').propose).toEqual({ allowed: false, reason: expect.stringContaining('3 propostas') as string });
    expect(getTurnActions(game.state, 'a').trade.allowed).toBe(true);
    expect(getTurnActions(game.state, 'b').propose.allowed).toBe(true);
    expectRule('INVALID_TRADE', () => game.act('a', offer));
  });
});
