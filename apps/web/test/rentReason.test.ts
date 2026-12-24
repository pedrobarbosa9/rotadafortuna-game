import { LANDS, RULESETS } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { formatMoney } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { describeEvent } from '../src/features/history/describeEvent';
import { FULL_GROUP, RENT_LEVELS, rentReason } from '../src/features/titles/rentReason';

describe('o porquê do aluguel', () => {
  it('o valor diz sozinho o que havia no terreno, em todos os bairros', () => {
    const { monopolyRentMultiplier } = RULESETS.tradicional.economy;
    for (const { id, rents } of LANDS) {
      const [base, ...built] = rents;
      expect(new Set([base * monopolyRentMultiplier, ...rents]).size, `${id} repete um aluguel`).toBe(7);
      expect(rentReason(id, base)).toBeNull();
      expect(rentReason(id, base * monopolyRentMultiplier)).toBe(FULL_GROUP);
      expect(built.map((amount) => rentReason(id, amount))).toEqual([...RENT_LEVELS]);
    }
  });

  it('os dois modos dobram o aluguel do grupo pela mesma conta, que a frase supõe', () => {
    const multipliers = Object.values(RULESETS).map(({ economy }) => economy.monopolyRentMultiplier);
    expect(new Set(multipliers).size).toBe(1);
  });

  it('não arrisca um motivo para empresas, cujo valor depende dos dados', () => {
    expect(rentReason('saci', 155_000)).toBeNull();
  });

  /** O que a mesa lê depois de "a" sair do Início e parar em Rio Vermelho, de "b". */
  const rentLine = (game: TestGame): string => {
    game.roll('a', 3, 4);
    const rent = game.lastEvents.find((event) => event.type === 'MONEY' && event.reason === 'RENT')!;
    return describeEvent(rent, game.state.players)!.text;
  };

  it('aparece no histórico quando o aluguel não é o básico', () => {
    expect(rentLine(new TestGame().give('b', 'rio-vermelho'))).toMatch(/ por Rio Vermelho\.$/);
    expect(rentLine(new TestGame().giveGroup('b', 'salvador'))).toMatch(/ por Rio Vermelho, com o grupo completo\.$/);
    expect(rentLine(new TestGame().giveGroup('b', 'salvador', 2))).toMatch(/ por Rio Vermelho, com 2 casas\.$/);
    expect(rentLine(new TestGame().giveGroup('b', 'salvador', 5))).toMatch(/ por Rio Vermelho, com hotel\.$/);
  });

  it('a construção diz quanto custou', () => {
    const game = new TestGame().giveGroup('a', 'belem').act('a', { type: 'BUILD', propertyId: 'umarizal' });
    const built = game.lastEvents.find(({ type }) => type === 'BUILT')!;
    expect(describeEvent(built, game.state.players)!.text).toBe(`A construiu uma casa em Umarizal por ${formatMoney(50_000)}.`);
  });
});
