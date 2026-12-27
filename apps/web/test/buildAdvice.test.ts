import { LANDS } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import type { TableRules } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { buildAdvice } from '../src/features/stage/buildAdvice';
import { groupOutlook } from '../src/features/titles/groupOutlook';

const plain = (text: string): string => text.replaceAll('\u00a0', ' ');
const advise = (game: TestGame) => {
  const advice = buildAdvice(game.state, 'a');
  return { ...advice, text: plain(advice.text) };
};
const table = (rules: Partial<TableRules> = {}) => new TestGame({ players: 3, rules });

describe('o conselho do fim do turno', () => {
  it('sem terreno nenhum, explica a regra', () => {
    expect(advise(table())).toEqual({ text: 'Para construir, é preciso ter o grupo completo.' });
    expect(advise(table().give('a', 'saci')).text).toBe('Para construir, é preciso ter o grupo completo.');
  });

  it('diz o que falta, de quem é, e já deixa a troca pronta quando uma pessoa só tem tudo', () => {
    expect(advise(table().give('a', 'cidade-velha').give('b', 'umarizal'))).toEqual({
      text: 'Para construir, é preciso ter o grupo completo. Falta Umarizal, de B, para fechar Belém.',
      deal: { toId: 'b', propertyIds: ['umarizal'] },
    });
    expect(advise(table().give('a', 'pelourinho').give('c', 'barra', 'rio-vermelho'))).toMatchObject({
      text: expect.stringContaining('Faltam Rio Vermelho e Barra, de C, para fechar Salvador.') as string,
      deal: { toId: 'c', propertyIds: ['rio-vermelho', 'barra'] },
    });
  });

  it('com o que falta livre ou espalhado, só informa', () => {
    expect(advise(table().give('a', 'cidade-velha'))).toEqual({
      text: 'Para construir, é preciso ter o grupo completo. Falta Umarizal, ainda sem dono, para fechar Belém.',
    });
    const spread = advise(table().give('a', 'pelourinho').give('b', 'barra'));
    expect(spread.text).toContain('Faltam Rio Vermelho (livre) e Barra (de B)');
    expect(spread.deal).toBeUndefined();
  });

  it('escolhe o grupo mais perto de fechar', () => {
    const game = table().give('a', 'pelourinho', 'savassi', 'pampulha').give('b', 'santa-tereza', 'barra', 'rio-vermelho');
    expect(advise(game).deal).toEqual({ toId: 'b', propertyIds: ['santa-tereza'] });
  });

  it('com o grupo na mão, manda construir ou diz o que impede', () => {
    expect(advise(table().giveGroup('a', 'belem'))).toEqual({ text: 'Belém está completo: construa para cobrar bem mais. O maior salto do aluguel vem na terceira casa.', canBuild: true });
    // Depois dela, a frase não serve mais.
    expect(advise(table().giveGroup('a', 'belem', 3)).text).toBe('Belém está completo: construa para cobrar bem mais.');
    expect(advise(table().giveGroup('a', 'belem').setCash('a', 20_000)).text).toBe('Belém está completo. Para construir nele, faltam CR$ 30.000.');
    expect(advise(table().giveGroup('a', 'belem').mortgaged('umarizal')).text).toBe('Belém está completo. Resgate as hipotecas do grupo antes de construir.');
    expect(advise(table().giveGroup('a', 'belem', 5)).text).toBe('Belém já tem hotel em todos os terrenos.');
  });

  it('o maior salto do aluguel vem mesmo na terceira casa, em todos os terrenos', () => {
    for (const { name, rents } of LANDS) {
      const jumps = [1, 2, 3, 4, 5].map((level) => rents[level]! - rents[level - 1]!);
      expect(jumps.indexOf(Math.max(...jumps)) + 1, name).toBe(3);
    }
  });

  it('acompanha a regra da mesa', () => {
    const visit = table({ buildRule: 'ON_VISIT' }).give('a', 'pelourinho').roll('a', 2, 3);
    expect(advise(visit)).toEqual({ text: 'Você parou em Pelourinho: pode construir ali agora, por CR$ 60.000.', canBuild: true });
    expect(advise(table({ buildRule: 'ON_VISIT' })).text).toBe('Para construir, pare em um terreno seu ou complete um grupo.');
    const free = table({ buildRule: 'ANY_LAND' });
    expect(advise(free).text).toBe('Nesta mesa dá para construir em qualquer terreno seu, na sua vez.');
    expect(advise(free.give('a', 'urca'))).toMatchObject({ canBuild: true });
  });
});

describe('o grupo de um terreno à venda', () => {
  it('diz para quem ele fecha a cor', () => {
    const { state } = table().give('b', 'cidade-velha').give('a', 'barra', 'rio-vermelho').give('c', 'savassi');
    expect(groupOutlook(state, 'umarizal')).toMatchObject({ name: 'Belém', closesFor: 'b' });
    expect(groupOutlook(state, 'pelourinho')).toMatchObject({ closesFor: 'a', others: [{ ownerId: 'a' }, { ownerId: 'a' }] });
    expect(groupOutlook(state, 'pampulha')).toMatchObject({ closesFor: null, others: [{ ownerId: null }, { ownerId: 'c' }] });
    expect(groupOutlook(state, 'saci')).toBeNull();
  });
});
