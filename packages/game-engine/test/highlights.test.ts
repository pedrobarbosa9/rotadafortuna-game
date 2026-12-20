import type { GameEvent, GameEventBody } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { HIGHLIGHT_EVENT_TYPES, selectHighlights } from '../src';

const events = (...bodies: GameEventBody[]): GameEvent[] => bodies.map((body, i) => ({ ...body, seq: i + 1, at: 0 }));
const rent = (amount: number): GameEventBody => ({ type: 'MONEY', from: 'a', to: 'b', amount, reason: 'RENT', propertyId: 'barra' });
const built = (level: number): GameEventBody => ({ type: 'BUILT', playerId: 'a', propertyId: 'barra', level });
const seqs = (list: GameEvent[]): number[] => list.map(({ seq }) => seq);

describe('o que marcou a partida', () => {
  it('traz os dois maiores aluguéis, na ordem em que aconteceram', () => {
    expect(seqs(selectHighlights(events(rent(10), rent(500), rent(30), rent(900))))).toEqual([2, 4]);
  });

  it('entre aluguéis iguais, vale o primeiro: a escolha não pode variar', () => {
    expect(seqs(selectHighlights(events(rent(50), rent(50), rent(50))))).toEqual([1, 2]);
  });

  it('só conta aluguel entre as cobranças, e hotel entre as obras', () => {
    const tax: GameEventBody = { type: 'MONEY', from: 'a', to: 'BANK', amount: 999, reason: 'TAX' };
    expect(seqs(selectHighlights(events(tax, built(4), built(5), rent(10))))).toEqual([3, 4]);
  });

  it('fica com os cinco últimos momentos', () => {
    expect(seqs(selectHighlights(events(...Array.from({ length: 8 }, () => built(5)))))).toEqual([4, 5, 6, 7, 8]);
  });

  it('partida sem nada marcante devolve lista vazia', () => {
    expect(selectHighlights(events({ type: 'TURN_STARTED', playerId: 'a', turn: 1 }))).toEqual([]);
  });

  it('não depende de nenhum tipo fora da lista que o servidor busca no banco', () => {
    const mixed = events({ type: 'TURN_STARTED', playerId: 'a', turn: 1 }, rent(10), built(5), { type: 'JAILED', playerId: 'a', reason: 'SPACE' });
    const fetched = mixed.filter(({ type }) => HIGHLIGHT_EVENT_TYPES.includes(type));
    expect(selectHighlights(fetched)).toEqual(selectHighlights(mixed));
  });
});
