import type { GameAction } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { getPropertyActions, isForSale } from '../src';
import { TestGame } from '../src/testing';
import { expectRule } from './helpers';

const sign = (propertyId: string, isOn = true): GameAction => ({ type: 'SET_FOR_SALE', propertyId, isOn });

describe('a placa "Vende-se"', () => {
  it('o dono põe e tira, também fora da vez, e a mesa só ouve quando ela é posta', () => {
    const game = new TestGame().give('b', 'urca', 'saci').act('b', sign('urca')).act('b', sign('saci'));
    expect(game.lastEvents).toMatchObject([{ type: 'PUT_UP_FOR_SALE', playerId: 'b', propertyId: 'saci' }]);
    expect(game.state.forSale).toEqual(['urca', 'saci']);
    expect(getPropertyActions(game.state, 'b', 'urca')).toMatchObject({ putUpForSale: { allowed: false }, takeOffSale: { allowed: true } });
    game.act('b', sign('urca', false));
    expect(game.lastEvents).toEqual([]);
    expect(isForSale(game.state, 'urca')).toBe(false);
    expect(game.state.forSale).toEqual(['saci']);
  });

  it('não vale em título de outra pessoa, livre, que não existe, repetida ou durante um leilão', () => {
    const game = new TestGame({ rules: { auctionOnDecline: true } }).give('a', 'urca').give('b', 'saci').act('a', sign('urca'));
    expectRule('NOT_OWNER', () => game.act('a', sign('saci')));
    expectRule('NOT_OWNER', () => game.act('a', sign('barra')));
    expectRule('UNKNOWN_PROPERTY', () => game.act('a', sign('constructor')));
    expectRule('INVALID_TRADE', () => game.act('a', sign('urca')));
    expectRule('INVALID_TRADE', () => game.act('b', sign('saci', false)));
    game.roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.state.phase).toBe('AUCTION');
    expectRule('WRONG_PHASE', () => game.act('a', sign('urca', false)));
  });

  it('não cabe onde há construções, e cai quando elas chegam', () => {
    const built = new TestGame().giveGroup('a', 'belem', 1);
    expectRule('HAS_BUILDINGS', () => built.act('a', sign('umarizal')));
    // Uma casa no vizinho já prende o grupo inteiro.
    const game = new TestGame().giveGroup('a', 'belem').give('a', 'urca').act('a', sign('umarizal')).act('a', sign('urca'));
    game.act('a', { type: 'BUILD', propertyId: 'cidade-velha' });
    expect(game.state.forSale).toEqual(['urca']);
    const loose = new TestGame({ rules: { buildRule: 'ANY_LAND' } }).giveGroup('a', 'belem').act('a', sign('umarizal'));
    loose.act('a', { type: 'BUILD', propertyId: 'cidade-velha' });
    expect(loose.state.forSale).toEqual(['umarizal']);
  });

  it('acompanha um título hipotecado, e cai com a troca, com a falência e com o abandono', () => {
    const terms = { offer: { cash: 10_000, propertyIds: [], cardIds: [] }, request: { cash: 0, propertyIds: ['urca'], cardIds: [] } };
    const game = new TestGame({ players: 3 }).give('b', 'urca', 'saci').act('b', sign('urca')).act('b', sign('saci'));
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', ...terms, acknowledgeMortgages: false }).act('b', { type: 'ACCEPT_TRADE', tradeId: 't1', acknowledgeMortgages: false });
    expect(game.property('urca').ownerId).toBe('a');
    expect(game.state.forSale).toEqual(['saci']);
    game.system({ type: 'ABANDON', playerId: 'b' });
    expect(game.state.forSale).toEqual([]);

    const broke = new TestGame({ players: 3 }).give('a', 'saci').act('a', sign('saci')).act('a', { type: 'MORTGAGE', propertyId: 'saci' });
    expect(broke.state.forSale).toEqual(['saci']);
    // O credor recebe o título, e não a placa.
    broke.giveGroup('b', 'brasilia', 5).setCash('a', 0).place('a', 36).roll('a', 1, 2).act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(broke.property('saci').ownerId).toBe('b');
    expect(broke.state.forSale).toEqual([]);
  });
});
