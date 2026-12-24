import { formatMoney, type CardEffect } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { BOARD, CARDS, COMPANIES, GROUPS, LANDS, getTitle, landsOfGroup, nextCompanyPosition } from '../src';

const countKind = (kind: string): number => BOARD.filter((space) => space.kind === kind).length;

describe('tabuleiro', () => {
  it('tem 40 casas na distribuição especificada', () => {
    expect(BOARD).toHaveLength(40);
    expect(BOARD.map((space) => space.position)).toEqual([...Array(40).keys()]);
    expect(countKind('LAND')).toBe(22);
    expect(countKind('COMPANY')).toBe(6);
    expect(countKind('EVENT')).toBe(6);
    expect(countKind('TAX') + countKind('BONUS')).toBe(2);
  });

  it('tem os cantos especiais nas esquinas', () => {
    expect([0, 10, 20, 30].map((position) => BOARD[position]!.kind)).toEqual([
      'START',
      'JAIL',
      'FREE',
      'GO_TO_JAIL',
    ]);
  });

  it('usa cada título exatamente uma vez', () => {
    const ids = BOARD.flatMap((space) => ('propertyId' in space ? [space.propertyId] : []));
    expect(new Set(ids).size).toBe(28);
    ids.forEach((id) => expect(getTitle(id)).toBeDefined());
  });
});

describe('títulos', () => {
  it('formam de sete a oito grupos com duas a quatro propriedades', () => {
    expect(GROUPS.length).toBeGreaterThanOrEqual(7);
    expect(GROUPS.length).toBeLessThanOrEqual(8);
    for (const group of GROUPS) {
      expect(landsOfGroup(group.id).length).toBeGreaterThanOrEqual(2);
      expect(landsOfGroup(group.id).length).toBeLessThanOrEqual(4);
    }
  });

  it('seguem curva progressiva de preço, aluguel e custo de construção', () => {
    for (let i = 1; i < LANDS.length; i++) {
      const previous = LANDS[i - 1]!;
      const current = LANDS[i]!;
      expect(current.price).toBeGreaterThan(previous.price);
      expect(current.buildCost).toBeGreaterThanOrEqual(previous.buildCost);
      current.rents.forEach((rent, level) => expect(rent).toBeGreaterThan(previous.rents[level]!));
    }
  });

  it('usam apenas inteiros e aluguéis crescentes por nível', () => {
    for (const land of LANDS) {
      const values = [land.price, land.buildCost, ...land.rents];
      values.forEach((value) => expect(Number.isInteger(value)).toBe(true));
      expect([...land.rents].sort((a, b) => a - b)).toEqual([...land.rents]);
    }
    expect(COMPANIES).toHaveLength(6);
  });
});

describe('cartas', () => {
  it('são 32, em dois conjuntos de 16, com identificadores e nomes únicos', () => {
    expect(CARDS).toHaveLength(32);
    expect(CARDS.filter((card) => card.deck === 'OPORTUNIDADE')).toHaveLength(16);
    expect(CARDS.filter((card) => card.deck === 'CONTRATEMPO')).toHaveLength(16);
    expect(new Set(CARDS.map((card) => card.id)).size).toBe(32);
    expect(new Set(CARDS.map((card) => card.name)).size).toBe(32);
  });

  it('descrevem no texto exatamente o que o efeito aplica', () => {
    const valuesOf = (effect: CardEffect): string[] => {
      if ('amount' in effect) return [formatMoney(effect.amount)];
      if (effect.type === 'REPAIRS') return [formatMoney(effect.perHouse), formatMoney(effect.perHotel)];
      if (effect.type === 'MOVE_BACK') return [`${effect.steps} casas`];
      if (effect.type === 'ADVANCE_TO') return [BOARD[effect.position]!.name];
      return [];
    };
    for (const card of CARDS) {
      for (const value of valuesOf(card.effect)) expect(card.text).toContain(value.replace('\u00a0', ' '));
      expect(card.keepable).toBe(card.effect.type === 'JAIL_PASS');
    }
  });

  it('fazem alguma coisa, e a que promete um valor o entrega', () => {
    for (const { text, effect } of CARDS) {
      // O verbo do texto diz para que lado o dinheiro vai, e de quem.
      const promised = [
        [/Receba CR\$ [\d.]+ de cada/, 'COLLECT_FROM_EACH'],
        [/Receba CR\$/, 'RECEIVE'],
        [/Pague CR\$ [\d.]+ a cada/, 'PAY_EACH'],
        [/(Pague|Contribua com) CR\$/, 'PAY'],
        [/CR\$ [\d.]+ por casa/, 'REPAIRS'],
        [/Recue/, 'MOVE_BACK'],
        [/guarde esta carta/i, 'JAIL_PASS'],
        [/direto para a detenção/, 'GO_TO_JAIL'],
        [/próxima empresa/, 'ADVANCE_TO_NEAREST_COMPANY'],
        [/./, 'ADVANCE_TO'],
      ] as const;
      expect(effect.type, text).toBe(promised.find(([wording]) => wording.test(text))![1]);
    }
  });

  it('avisam do salário sempre que o caminho pode passar pelo Início, e só então', () => {
    const destinationOf = (effect: CardEffect, from: number): number | null => {
      if (effect.type === 'ADVANCE_TO') return effect.position;
      return effect.type === 'ADVANCE_TO_NEAREST_COMPANY' ? nextCompanyPosition(from) : null;
    };
    for (const card of CARDS) {
      const origins = BOARD.filter((space) => space.kind === 'EVENT' && space.deck === card.deck).map(({ position }) => position);
      const canPassStart = origins.some((from) => {
        const to = destinationOf(card.effect, from);
        return to !== null && to <= from;
      });
      expect(/receba o salário/i.test(card.text), card.name).toBe(canPassStart);
    }
  });
});
