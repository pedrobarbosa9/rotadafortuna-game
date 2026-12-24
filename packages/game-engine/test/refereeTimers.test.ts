import type { GameAction } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../src';
import { TestGame, chooseBotMove, chooseRandomMove } from '../src/testing';
import { Referee, type Deadline } from './referee';
import { Tally, referee } from './refereeMatch';

const MINUTE = 60_000;

describe('o juiz também confere prazos', () => {
  const tally = new Tally();

  it('em 120 partidas com relógio, com gente que perde o prazo, com e sem leilão', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const rules = { ...CLASSIC.rules, auctionOnDecline: seed % 2 === 1 };
      const choose = seed % 3 ? chooseRandomMove : chooseBotMove;
      const timeLimitMs = (20 + (seed % 5) * 25) * 60_000;
      tally.add(referee({ seed: seed + 9_000, players: 2 + (seed % 5), rules, choose, maxMoves: 3_000, timeLimitMs }));
    }
  }, 120_000);

  it('passando pelo fim do tempo e por turnos concluídos pelo jogo', () => {
    expect(tally.rare(['GAME_OVER:TIME_UP', 'TURN_TIMED_OUT', 'AUCTION_WON', 'DEBT_PENDING'])).toEqual([]);
  });
});

/** Uma mesa montada, com o juiz lendo cada transição a partir daí. */
class JudgedGame extends TestGame {
  private judge: Referee | null = null;

  /** Daqui em diante o juiz acompanha. Só no início de um turno. */
  judged(): this {
    this.judge = Referee.at(this.state, { ...CLASSIC.rules, auctionOnDecline: this.state.ruleset.auctionOnDecline });
    return this;
  }

  private review(): this {
    for (const event of this.lastEvents) this.judge!.read(event);
    expect(this.judge!.compare(this.state)).toEqual([]);
    return this;
  }

  play(playerId: string, action: GameAction, ...dice: number[]): this {
    return this.act(playerId, action, ...dice).review();
  }

  expire(deadline: Deadline, ...dice: number[]): this {
    const type = ({ TURN: 'TURN_TIMEOUT', AUCTION: 'AUCTION_TIMEOUT', GAME: 'TIME_UP' } as const)[deadline];
    this.judge!.expire(deadline);
    return this.system({ type }, ...dice).review();
  }

  get rarities(): string[] {
    return this.judge!.rarities;
  }
}

/** Raras demais para o sorteio: cada uma é montada, e o juiz confere o desfecho. */
describe('bordas raras, segundo o juiz', () => {
  it('a mesma carta quebra duas pessoas fora da vez, e o turno de quem a tirou continua', () => {
    const game = new JudgedGame({ players: 4 }).setCash('b', 10_000).setCash('c', 0).give('c', 'saci').mortgaged('saci');
    game.stackCard('op-bolao').place('a', 15).judged();
    game.play('a', { type: 'ROLL' }, 1, 2);
    game.play('b', { type: 'DECLARE_BANKRUPTCY' }).play('c', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.rarities).toEqual(['faliu fora da vez', 'faliu fora da vez']);
    // De "b", os 10 mil; de "c", só o título hipotecado; de "d", os 30 mil inteiros.
    expect(game.player('a').cash).toBe(1_500_000 + 40_000);
    expect(game.property('saci')).toMatchObject({ ownerId: 'a', mortgaged: true });
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', currentPlayerId: 'a' });
    game.play('a', { type: 'END_TURN' });
    expect(game.state.currentPlayerId).toBe('d');
  });

  it('com o banco sem casas, o devedor com hotéis só tem a venda do grupo inteiro, e ela basta', () => {
    const game = new JudgedGame({ players: 2 }).giveGroup('a', 'belem', 5).setCash('a', 0);
    for (const group of ['rio-sp', 'brasilia', 'salvador', 'recife-olinda']) game.giveGroup('b', group, 4);
    game.giveGroup('b', 'belo-horizonte', 3).setLevel('santa-tereza', 2);
    expect(game.state.bank.houses).toBe(0);
    game.place('a', 35).judged();
    game.play('a', { type: 'ROLL' }, 1, 2);
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    expect(() => game.act('a', { type: 'SELL_BUILDING', propertyId: 'umarizal' })).toThrow(/não tem 4 casas/);
    expect(() => game.act('a', { type: 'DECLARE_BANKRUPTCY' })).toThrow(/ainda consegue pagar/);
    game.play('a', { type: 'LIQUIDATE_GROUP', groupId: 'belem' }).play('a', { type: 'PAY_DEBT' });
    expect(game.rarities).toEqual(['grupo com hotel vendido sem casas no banco']);
    expect(game.player('a').cash).toBe(2 * 5 * 25_000 - 120_000);
    expect(game.state.bank).toMatchObject({ houses: 0, hotels: 12 });
  });

  it('terceira falha na detenção sem dinheiro: encerra o turno, e no seguinte a fiança vira dívida', () => {
    const game = new JudgedGame({ players: 2 }).jail('a', 2).setCash('a', 0).give('a', 'saci').judged();
    game.play('a', { type: 'ROLL' }, 1, 2);
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    game.play('a', { type: 'END_TURN' }).play('b', { type: 'ROLL' }, 4, 6).play('b', { type: 'END_TURN' });
    expect(() => game.act('a', { type: 'ROLL' }, 5, 5)).toThrow(/tentativas acabaram/);
    game.play('a', { type: 'PAY_BAIL' });
    expect(game.rarities).toEqual(['fiança obrigatória sem saldo']);
    game.play('a', { type: 'MORTGAGE', propertyId: 'saci' }).play('a', { type: 'PAY_DEBT' });
    expect(game.player('a')).toMatchObject({ jailed: false, cash: 80_000 - 50_000 });
    game.play('a', { type: 'ROLL' }, 4, 6);
    expect(game.player('a').position).toBe(20);
  });

  it('terceira falha sem dinheiro nem bens: a fiança leva à falência com o banco', () => {
    const game = new JudgedGame({ players: 3 }).jail('a', 3).setCash('a', 10_000).judged();
    game.play('a', { type: 'PAY_BAIL' }).play('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.player('a').status).toBe('BANKRUPT');
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('o tempo acaba com dívida que nem vendendo tudo se paga: falência, e o credor fica com o que havia', () => {
    const game = new JudgedGame({ players: 3, timeLimitMs: MINUTE }).giveGroup('b', 'salvador', 5).setCash('a', 90_000);
    game.give('a', 'lago-sul').place('a', 0).judged();
    game.play('a', { type: 'ROLL' }, 3, 4);
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    game.now += MINUTE;
    game.expire('GAME');
    expect(game.rarities).toEqual(['tempo acabou com dívida maior que o saldo']);
    expect(game.player('a')).toMatchObject({ status: 'BANKRUPT', cash: 0 });
    expect(game.player('b').cash).toBe(1_500_000 + 90_000);
    expect(game.property('lago-sul').ownerId).toBe('b');
    expect(game.state.result).toMatchObject({ winnerId: 'b', reason: 'TIME_UP' });
  });

  it('o tempo acaba com várias dívidas da mesma carta: hipoteca o que precisa e paga a todos', () => {
    const game = new JudgedGame({ players: 4, timeLimitMs: MINUTE }).setCash('a', 40_000).give('a', 'saci');
    game.stackCard('co-churrasco').place('a', 9).judged();
    game.play('a', { type: 'ROLL' }, 1, 2);
    game.now += MINUTE;
    game.expire('GAME');
    expect(['b', 'c', 'd'].map((id) => game.player(id).cash - 1_500_000)).toEqual([25_000, 25_000, 25_000]);
    expect(game.player('a').cash).toBe(40_000 + 80_000 - 75_000);
    expect(game.property('saci').mortgaged).toBe(true);
  });

  it('o tempo acaba com duas pessoas devendo a mesma carta: uma hipoteca, a outra vai à falência', () => {
    const game = new JudgedGame({ players: 4, timeLimitMs: MINUTE }).setCash('b', 0).give('b', 'saci').setCash('c', 10_000);
    game.stackCard('op-bolao').place('a', 15).judged();
    game.play('a', { type: 'ROLL' }, 1, 2);
    game.now += MINUTE;
    game.expire('GAME');
    expect(game.player('a').cash).toBe(1_500_000 + 30_000 + 10_000 + 30_000);
    expect(game.player('b')).toMatchObject({ status: 'ACTIVE', cash: 80_000 - 30_000 });
    expect(game.player('c').status).toBe('BANKRUPT');
    expect(game.state.result).toMatchObject({ winnerId: 'a', reason: 'TIME_UP' });
  });

  it('o tempo acaba com a mesma carta levando duas pessoas à falência, uma depois da outra', () => {
    const game = new JudgedGame({ players: 4, timeLimitMs: MINUTE }).setCash('b', 0).give('b', 'saci').setCash('c', 20_000).setCash('d', 5_000);
    game.stackCard('op-bolao').place('a', 15).judged();
    game.play('a', { type: 'ROLL' }, 1, 2);
    game.now += MINUTE;
    game.expire('GAME');
    expect(game.player('a').cash).toBe(1_500_000 + 30_000 + 20_000 + 5_000);
    expect(['b', 'c', 'd'].map((id) => game.player(id).status)).toEqual(['ACTIVE', 'BANKRUPT', 'BANKRUPT']);
    expect(game.state.result!.standings.map(({ playerId }) => playerId)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('o tempo acaba com só duas pessoas e uma falência: o motivo do fim continua sendo o tempo', () => {
    const game = new JudgedGame({ players: 2, timeLimitMs: MINUTE }).giveGroup('b', 'salvador', 5).setCash('a', 0).judged();
    game.play('a', { type: 'ROLL' }, 3, 4);
    game.now += MINUTE;
    game.expire('GAME');
    expect(game.state.result).toMatchObject({ winnerId: 'b', reason: 'TIME_UP' });
    expect(game.state.result!.standings.map(({ playerId }) => playerId)).toEqual(['b', 'a']);
  });

  it('o tempo acaba no meio de um leilão: o maior lance não vale e o título fica sem dono', () => {
    const game = new JudgedGame({ players: 3, rules: { auctionOnDecline: true }, timeLimitMs: MINUTE }).judged();
    game.play('a', { type: 'ROLL' }, 1, 2).play('a', { type: 'DECLINE_PURCHASE' }).play('b', { type: 'BID', amount: 700_000 });
    game.now += MINUTE;
    game.expire('GAME');
    expect(game.rarities).toEqual(['tempo acabou durante um leilão']);
    expect(game.property('umarizal').ownerId).toBeNull();
    expect(game.player('b').cash).toBe(1_500_000);
  });
});
