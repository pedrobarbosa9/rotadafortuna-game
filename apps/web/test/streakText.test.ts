import { TestGame } from '@rota/game-engine/testing';
import { previewRaise } from '@rota/game-engine';
import type { GameAction, GameEvent, GameState } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { describeStreak, foldStreaks, summarize } from '../src/features/history/streakText';
import { momentAt } from '../src/features/stage/moment';

const plain = (text: string | null | undefined): string => (text ?? '').replaceAll('\u00a0', ' ');

/** Joga e guarda tudo o que aconteceu, como a tela faz. */
function record(game: TestGame, playerId: string, actions: GameAction[]): { state: GameState; history: GameEvent[] } {
  const history = [...game.lastEvents];
  for (const action of actions) history.push(...game.act(playerId, action).lastEvents);
  return { state: game.state, history };
}

const build = (...ids: string[]): GameAction[] => ids.map((propertyId) => ({ type: 'BUILD', propertyId }));
const inHand = (): TestGame => new TestGame().giveGroup('a', 'belem').setCash('a', 3_000_000).roll('a', 1, 2);

describe('uma sequência de obras, vendas ou hipotecas', () => {
  it('vira uma linha só no histórico, com o total e como cada terreno ficou', () => {
    const { state, history } = record(inHand(), 'a', build('cidade-velha', 'umarizal', 'cidade-velha'));
    const lines = foldStreaks(history).flatMap((piece) => describeStreak(piece, state) ?? []);
    expect(lines.map(({ text }) => plain(text))).toEqual(['A construiu 3 casas, por CR$ 150.000. Agora: Cidade Velha com 2 casas e Umarizal com 1 casa.']);
    // Nada se perde nem muda de ordem.
    expect(foldStreaks(history).flat()).toEqual(history);
  });

  it('um passo sozinho continua com a frase dele', () => {
    const { state, history } = record(inHand(), 'a', build('umarizal'));
    expect(foldStreaks(history).map((piece) => describeStreak(piece, state)).filter(Boolean)).toEqual([]);
  });

  it('termina quando outra coisa acontece, e não junta pessoas diferentes', () => {
    const built = (playerId: string, seq: number): GameEvent => ({ type: 'BUILT', playerId, propertyId: 'umarizal', level: 1, seq, at: 0 });
    const turn: GameEvent = { type: 'TURN_STARTED', playerId: 'b', turn: 2, seq: 3, at: 0 };
    expect(foldStreaks([built('a', 1), built('a', 2), turn, built('a', 4), built('b', 5)]).map((piece) => piece.length)).toEqual([2, 1, 1, 1]);
  });

  it('no meio da mesa, o cartão cresce com ela em vez de trocar a cada casa', () => {
    const { state, history } = record(inHand(), 'a', build('cidade-velha', 'umarizal', 'cidade-velha'));
    const cards = history.filter(({ type }) => type === 'BUILT').map((event) => momentAt(history, event, state, 'b')!);
    expect(cards.map(({ title }) => title)).toEqual(['A construiu uma casa em Cidade Velha', 'A construiu 2 casas', 'A construiu 3 casas']);
    expect(new Set(cards.map(({ seq }) => seq)).size).toBe(1);
    expect(momentAt(history, history.findLast(({ type }) => type === 'BUILT')!, state, 'a')).toMatchObject({ title: 'Você construiu 3 casas', amount: 150_000, isMine: true });
  });

  it('vender tudo de um grupo apaga o que se ergueu nele logo antes', () => {
    const { state, history } = record(inHand(), 'a', [...build('cidade-velha'), { type: 'LIQUIDATE_GROUP', groupId: 'belem' }]);
    expect(summarize(history, state.ruleset.economy)).toMatchObject({ deed: 'construiu 1 casa e vendeu tudo de Belém', places: '' });
  });

  it('conta hotéis à parte, e o último nível de cada terreno', () => {
    const game = new TestGame().giveGroup('a', 'belem', 4).setCash('a', 3_000_000).roll('a', 1, 2);
    const { state, history } = record(game, 'a', build('cidade-velha', 'umarizal'));
    expect(summarize(history, state.ruleset.economy)).toMatchObject({ deed: 'construiu 2 hotéis', places: 'Agora: Cidade Velha com 1 hotel e Umarizal com 1 hotel' });
  });

  it('antes de pagar uma dívida, diz o que iria embora e quanto entraria, mesmo se o credor é o banco', () => {
    // Malha Fina: 120 mil para o banco.
    const { state } = new TestGame().setCash('a', 10_000).give('a', 'saci').giveGroup('a', 'belem', 1).place('a', 31).roll('a', 4, 3);
    expect(state.phase).toBe('DEBT_RESOLUTION');
    const plan = summarize(previewRaise(state, 'a'), state.ruleset.economy, 'present')!;
    expect(plan).toMatchObject({ isIncome: true, deed: 'vende 2 casas e hipoteca 1 título' });
    expect(plan.places).toBe('Depois: Umarizal sem construções e Cidade Velha sem construções. Hipotecas: Saci Mobilidade');
    expect(plan.amount! + 10_000).toBeGreaterThanOrEqual(120_000);
  });
});
