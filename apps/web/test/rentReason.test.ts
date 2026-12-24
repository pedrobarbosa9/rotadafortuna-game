import { LANDS, rentTable } from '@rota/game-engine';
import { TestGame, rulesetWith } from '@rota/game-engine/testing';
import { formatMoney } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { describeEvent } from '../src/features/history/describeEvent';
import { FULL_GROUP, rentReason } from '../src/features/titles/rentReason';

describe('o porquê do aluguel', () => {
  it('o valor diz sozinho o que havia no terreno, em todos os bairros e com quaisquer regras da mesa', () => {
    for (const housesPerHotel of [3, 4] as const) {
      const labels = ['com 1 casa', 'com 2 casas', 'com 3 casas', 'com 4 casas'].slice(0, housesPerHotel);
      for (const hotelRentPercent of [100, 125, 150, 175, 200]) {
        const { economy } = rulesetWith({ housesPerHotel, hotelRentPercent });
        for (const land of LANDS) {
          const { basic, fullGroup, built } = rentTable(land, economy);
          expect(rentReason(economy, land.id, basic)).toBeNull();
          expect(rentReason(economy, land.id, fullGroup)).toBe(FULL_GROUP);
          expect(built.map(({ rent }) => rentReason(economy, land.id, rent))).toEqual([...labels, 'com hotel']);
        }
      }
    }
  });

  it('onde o grupo completo não dobra, o aluguel do terreno vazio não tem o que explicar', () => {
    const { economy } = rulesetWith({ doublesFullGroupRent: false });
    for (const land of LANDS) expect(rentReason(economy, land.id, land.rents[0])).toBeNull();
  });

  it('não arrisca um motivo para empresas, cujo valor depende dos dados', () => {
    expect(rentReason(rulesetWith().economy, 'saci', 155_000)).toBeNull();
  });

  /** O que a mesa lê depois de "a" sair do Início e parar em Rio Vermelho, de "b". */
  const rentLine = (game: TestGame): string => {
    game.roll('a', 3, 4);
    const rent = game.lastEvents.find((event) => event.type === 'MONEY' && event.reason === 'RENT')!;
    return describeEvent(rent, game.state)!.text;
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
    expect(describeEvent(built, game.state)!.text).toBe(`A construiu uma casa em Umarizal por ${formatMoney(50_000)}.`);
  });

  it('vendido o hotel, a frase diz hotel também onde ele vem depois de três casas', () => {
    for (const housesPerHotel of [3, 4] as const) {
      const game = new TestGame({ rules: { housesPerHotel } }).giveGroup('a', 'belem', 5);
      game.act('a', { type: 'SELL_BUILDING', propertyId: 'umarizal' });
      expect(describeEvent(game.lastEvents[0]!, game.state)!.text).toBe('A vendeu o hotel de Umarizal.');
      game.act('a', { type: 'SELL_BUILDING', propertyId: 'cidade-velha' }).act('a', { type: 'SELL_BUILDING', propertyId: 'umarizal' });
      expect(describeEvent(game.lastEvents[0]!, game.state)!.text).toBe('A vendeu uma casa de Umarizal.');
    }
  });
});
