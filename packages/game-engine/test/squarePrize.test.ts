import { describe, expect, it } from 'vitest';
import { TestGame } from '../src/testing';

const PRIZE = { rules: { squarePrize: true } };
/** Praça Livre 20, Malha Fina 38: a dez casas da detenção e a duas do Início. */
const SQUARE = 20;
const TAX = 38;

describe('prêmio da Praça Livre', () => {
  it('imposto, multa de carta e fiança ficam lá; o que é entre jogadores ou por vontade, não', () => {
    const game = new TestGame(PRIZE).place('a', TAX - 3).roll('a', 1, 2);
    expect(game.state.bank.squarePrize).toBe(120_000);
    game.act('a', { type: 'END_TURN' });
    // Comprar é escolha, e não obrigação.
    game.roll('b', 1, 2).act('b', { type: 'BUY' }).act('b', { type: 'END_TURN' });
    expect(game.state.bank.squarePrize).toBe(120_000);
    game.jail('a').act('a', { type: 'PAY_BAIL' });
    expect(game.state.bank.squarePrize).toBe(170_000);
    // A 1 + 2 da casa de Contratempo, com uma multa de CR$ 80.000 no topo do baralho.
    game.stackCard('co-embargo').place('a', 9).roll('a', 1, 2);
    expect(game.state.bank.squarePrize).toBe(250_000);
  });

  it('quem para na praça leva tudo, e ela recomeça do zero', () => {
    const game = new TestGame(PRIZE).place('a', TAX - 3).roll('a', 1, 2).act('a', { type: 'END_TURN' });
    game.place('b', SQUARE - 3).roll('b', 1, 2);
    expect(game.player('b').cash).toBe(1_500_000 + 120_000);
    expect(game.state.bank.squarePrize).toBe(0);
    expect(game.lastEvents).toContainEqual(expect.objectContaining({ type: 'MONEY', from: 'BANK', to: 'b', amount: 120_000, reason: 'SQUARE_PRIZE' }));
  });

  it('com a praça vazia, parar nela não é notícia', () => {
    const game = new TestGame(PRIZE).place('a', SQUARE - 3).roll('a', 1, 2);
    expect(game.player('a').cash).toBe(1_500_000);
    expect(game.lastEvents.some((event) => event.type === 'MONEY' && event.reason === 'SQUARE_PRIZE')).toBe(false);
  });

  it('uma dívida só entra quando é paga, e a de quem quebra não entra', () => {
    const game = new TestGame({ ...PRIZE, players: 3 }).give('a', 'urca').setCash('a', 10_000).place('a', TAX - 3).roll('a', 1, 2);
    expect(game.state).toMatchObject({ phase: 'DEBT_RESOLUTION', bank: { squarePrize: 0 } });
    game.act('a', { type: 'MORTGAGE', propertyId: 'urca' }).act('a', { type: 'PAY_DEBT' });
    expect(game.state.bank.squarePrize).toBe(120_000);

    const broke = new TestGame({ ...PRIZE, players: 3 }).setCash('a', 10_000).place('a', TAX - 3).roll('a', 1, 2);
    broke.act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(broke.state.bank.squarePrize).toBe(0);
  });

  it('aluguel é entre jogadores: não passa pela praça', () => {
    const game = new TestGame(PRIZE).give('b', 'umarizal').roll('a', 1, 2);
    expect(game.player('b').cash).toBeGreaterThan(1_500_000);
    expect(game.state.bank.squarePrize).toBe(0);
  });

  it('sem a regra, nada se junta', () => {
    const game = new TestGame().place('a', TAX - 3).roll('a', 1, 2).act('a', { type: 'END_TURN' });
    game.place('b', SQUARE - 3).roll('b', 1, 2);
    expect(game.state.bank.squarePrize).toBe(0);
    expect(game.player('b').cash).toBe(1_500_000);
  });
});
