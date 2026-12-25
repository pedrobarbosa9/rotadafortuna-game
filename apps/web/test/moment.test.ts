import type { GameEvent, GameEventBody, GameState } from '@rota/shared';
import { TestGame } from '@rota/game-engine/testing';
import { describe, expect, it } from 'vitest';
import { momentOf, type Moment } from '../src/features/stage/moment';

const plain = (text: string | null | undefined): string => (text ?? '').replaceAll('\u00a0', ' ');
const eventOf = (body: GameEventBody): GameEvent => ({ ...body, seq: 7, at: 0 });
const read = (state: GameState, body: GameEventBody, myId = 'a'): Moment | null => momentOf(eventOf(body), state, myId);
const side = (cash = 0, propertyIds: string[] = []) => ({ cash, propertyIds, cardIds: [] });

describe('o cartão do último acontecimento', () => {
  const rent = { type: 'MONEY', from: 'a', to: 'b', amount: 290_000, reason: 'RENT', propertyId: 'pelourinho' } as const;

  it('o aluguel diz quem pagou, a quem, quanto e por quê, do ponto de vista de quem lê', () => {
    const { state } = new TestGame({ players: 3 });
    expect(read(state, rent, 'a')).toMatchObject({ title: 'Você pagou aluguel a B', amount: 290_000, tone: 'bad', detail: 'Pelourinho, com 3 casas', actors: ['a', 'b'], isMine: true });
    expect(read(state, rent, 'b')).toMatchObject({ title: 'A pagou aluguel a você', tone: 'good', isMine: true });
    expect(read(state, rent, 'c')).toMatchObject({ title: 'A pagou aluguel a B', tone: 'neutral', isMine: false });
  });

  it('o leilão compara o que se pagou com o preço de tabela e interessa a todos', () => {
    const { state } = new TestGame({ players: 3 });
    const won = (amount: number) => read(state, { type: 'AUCTION_WON', playerId: 'b', propertyId: 'umarizal', amount }, 'c')!;
    expect(plain(won(45_000).detail)).toBe('Tabela: CR$ 90.000, 50% a menos');
    expect(plain(won(180_000).detail)).toBe('Tabela: CR$ 90.000, 100% a mais');
    expect(plain(won(90_000).detail)).toBe('Tabela: CR$ 90.000, o mesmo valor');
    expect(won(45_000)).toMatchObject({ title: 'B arrematou Umarizal', amount: 45_000, isMine: true });
    // O relógio não chegou ao fim: o resultado diz por quê.
    const early = read(state, { type: 'AUCTION_WON', playerId: 'b', propertyId: 'umarizal', amount: 90_000, isEarly: true }, 'c')!;
    expect(plain(early.detail)).toBe('Tabela: CR$ 90.000, o mesmo valor. Ninguém mais cobriu o lance');
  });

  it('avisa quem fechou um grupo, na compra e na troca, só depois de a jogada valer', () => {
    const before = new TestGame().give('a', 'cidade-velha').state;
    const bought = { type: 'PROPERTY_BOUGHT', playerId: 'a', propertyId: 'umarizal', price: 90_000 } as const;
    expect(read(before, bought)!.detail).toBeNull();
    expect(read(new TestGame().giveGroup('a', 'belem').state, bought)!.detail).toBe('Completou Belém');
  });

  it('a troca diz com o que cada um ficou, começando por quem lê', () => {
    const { state } = new TestGame({ players: 3 }).giveGroup('a', 'belem').give('b', 'urca');
    const trade = { id: 't1', fromId: 'b', toId: 'a', offer: side(50_000, ['umarizal']), request: side(0, ['urca']), mortgagedIds: [] };
    const mine = read(state, { type: 'TRADE_ACCEPTED', trade }, 'a')!;
    expect(mine.title).toBe('Negócio fechado com B');
    expect(mine.sides.map(({ text }) => plain(text))).toEqual(['Você ficou com Umarizal e CR$ 50.000 e completou Belém', 'B ficou com Urca']);
    expect(read(state, { type: 'TRADE_ACCEPTED', trade }, 'c')!.title).toBe('B e A fecharam negócio');
  });

  it('a recusa chega a quem propôs, e não a quem recusou nem ao resto da mesa', () => {
    const { state } = new TestGame({ players: 3 });
    const trade = { id: 't1', fromId: 'a', toId: 'b', offer: side(100_000), request: side(0, ['urca']), mortgagedIds: [] };
    const closed = (outcome: 'DECLINED' | 'CANCELED' | 'INVALIDATED', myId: string) => read(state, { type: 'TRADE_CLOSED', trade, outcome }, myId);
    expect(closed('DECLINED', 'a')).toMatchObject({ title: 'B recusou sua proposta', isMine: true });
    expect(plain(closed('DECLINED', 'a')!.detail)).toBe('CR$ 100.000 por Urca');
    expect(closed('DECLINED', 'b')).toBeNull();
    expect(closed('DECLINED', 'c')).toBeNull();
    expect(closed('CANCELED', 'b')).toMatchObject({ title: 'A retirou a proposta' });
    expect(closed('CANCELED', 'a')).toBeNull();
    // Vem logo depois do negócio ou da cobrança que a derrubou: um cartão dela esconderia o que importa.
    expect(closed('INVALIDATED', 'a')).toBeNull();
  });

  it('o que não muda a partida de ninguém fica só no histórico', () => {
    const { state } = new TestGame();
    expect(read(state, { type: 'DICE_ROLLED', playerId: 'a', dice: [1, 2], purpose: 'MOVE', doublesCount: 0 })).toBeNull();
    expect(read(state, { type: 'TURN_STARTED', playerId: 'a', turn: 3 })).toBeNull();
    expect(read(state, { type: 'MONEY', from: 'a', to: 'BANK', amount: 5, reason: 'PURCHASE' })).toBeNull();
  });
});
