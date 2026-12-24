import { PRESETS } from '@rota/game-engine';
import { rulesetWith } from '@rota/game-engine/testing';
import { formatMoney } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { hintText, takeHint, type HintId } from '../src/features/help/hints';
import { answers, topicHelp, type TopicId } from '../src/features/help/rulesText';

const TOPICS: TopicId[] = ['tabuleiro', 'vez', 'compra', 'detencao', 'divida', 'leilao', 'negociacao', 'escritura', 'gestao'];
const HINTS: HintId[] = ['compra', 'leilao', 'detencao', 'divida', 'construir'];
const TABLES = [...PRESETS.map(({ rules }) => rulesetWith(rules)), rulesetWith({ housesPerHotel: 3, doublesFullGroupRent: false })];

function fakeStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

describe('ajuda de cada painel', () => {
  it('nenhum texto fica com buraco, em qualquer mesa, com e sem relógio', () => {
    for (const ruleset of TABLES) {
      const texts = [
        ...TOPICS.flatMap((topic) => [true, false].flatMap((isTimed) => topicHelp(topic, ruleset, isTimed).paragraphs)),
        ...HINTS.map((id) => hintText(id, ruleset)),
        ...Object.values(answers(ruleset)).map(({ answer }) => answer),
      ];
      for (const text of texts) expect(text).toMatch(/^(?!.*(undefined|null|NaN|\[object)).+\.$/s);
    }
  });

  it('os valores são os da mesa, e não os da Clássica', () => {
    const ruleset = rulesetWith({ bail: 200_000, salary: 70_000, housesPerHotel: 3, decisionSeconds: 45, auctionOnDecline: true, auctionSeconds: 15 });
    const text = (topic: TopicId): string => topicHelp(topic, ruleset, true).paragraphs.join(' ');
    expect(text('detencao')).toContain(formatMoney(200_000));
    expect(text('tabuleiro')).toContain(formatMoney(70_000));
    expect(text('escritura')).toContain('Depois de três casas vem o hotel');
    expect(text('vez')).toContain('45 segundos');
    expect(text('leilao')).toContain('15 segundos');
    expect(text('compra')).toContain('vai a leilão');
    expect(topicHelp('compra', rulesetWith(), false).paragraphs.join(' ')).toContain('continua sem dono');
  });
});

describe('dicas de primeira vez', () => {
  it('cada uma aparece uma vez por navegador', () => {
    const store = fakeStorage();
    expect(HINTS.map((id) => takeHint(id, store))).toEqual(HINTS.map(() => true));
    expect(HINTS.map((id) => takeHint(id, store))).toEqual(HINTS.map(() => false));
  });

  it('sem poder lembrar, não aparece nenhuma', () => {
    expect(takeHint('compra', null)).toBe(false);
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(takeHint('compra', full)).toBe(false);
  });
});
