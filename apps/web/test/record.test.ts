import { applyAction } from '@rota/game-engine';
import { TestGame, chooseBotMove, seededRng } from '@rota/game-engine/testing';
import type { GameState, Standing } from '@rota/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/features/record/achievements';
import { clearRecord, noteMatch, readRecord } from '../src/features/record/record';
import { browserStore } from '../src/services/storage';

const KEY = 'rota-da-fortuna:partidas';
beforeEach(clearRecord);

/** Uma partida encerrada por acordo, em que "a" fica no lugar pedido. */
function finished(id: string, { place = 1, players = 2, arrange = () => undefined }: { place?: number; players?: number; arrange?: (game: TestGame) => unknown } = {}): GameState {
  const game = new TestGame({ players });
  game.state.id = id;
  // Empatados no dinheiro, o desempate é outra regra. Aqui "a" sai na frente, a não ser que o teste peça o contrário.
  for (const id of game.state.order.slice(1)) game.setCash(id, 1_000);
  arrange(game);
  if (place > 1) game.setCash('b', 9_000_000);
  game.act('a', { type: 'PROPOSE_END' });
  const proposalId = game.state.ending!.id;
  for (const voter of game.state.order.slice(1)) game.act(voter, { type: 'ANSWER_END', proposalId, agrees: true });
  return game.state;
}
const names = (state: GameState): string[] => noteMatch(state, 'a').map(({ id }) => id);

describe('minhas partidas', () => {
  it('soma partidas e vitórias, guarda o maior patrimônio e a lista, da mais recente à mais antiga', () => {
    noteMatch(finished('um'), 'a');
    noteMatch(finished('dois', { place: 2 }), 'a');
    const record = readRecord();
    expect(record).toMatchObject({ games: 2, wins: 1, bestWorth: 1_500_000 });
    expect(record.recent.map(({ gameId, place, players }) => [gameId, place, players])).toEqual([['dois', 2, 2], ['um', 1, 2]]);
  });

  it('a mesma partida conta uma vez só, e recarregar a tela de fim mostra as mesmas conquistas', () => {
    const state = finished('um');
    const first = names(state);
    expect(first).toContain('primeira-vitoria');
    expect(names(state)).toEqual(first);
    expect(readRecord()).toMatchObject({ games: 1, wins: 1 });
    expect(names(finished('dois'))).not.toContain('primeira-vitoria');
  });

  it('cada conquista vem quando se cumpre, e não uma unidade antes', () => {
    const stats = (change: Partial<GameState['players'][string]['stats']>) => (game: TestGame) => Object.assign(game.player('a').stats, change);
    const cases: [string, Parameters<typeof finished>[1], Parameters<typeof finished>[1]][] = [
      ['pe-na-estrada', { arrange: stats({ laps: 14 }) }, { arrange: stats({ laps: 15 }) }],
      ['negociador', { arrange: stats({ trades: 2 }) }, { arrange: stats({ trades: 3 }) }],
      ['conglomerado', { arrange: (game) => game.give('a', 'saci', 'boto', 'iara') }, { arrange: (game) => game.give('a', 'saci', 'boto', 'iara', 'boitata') }],
      ['rede-hoteleira', { arrange: (game) => game.giveGroup('a', 'belem', 5) }, { arrange: (game) => game.giveGroup('a', 'salvador', 5) }],
      ['senhorio', { arrange: stats({ rentReceived: 1_999_999 }) }, { arrange: stats({ rentReceived: 2_000_000 }) }],
      ['ficha-limpa', { arrange: stats({ timesJailed: 1, laps: 5 }) }, { arrange: stats({ laps: 5 }) }],
      ['ficha-limpa', { arrange: stats({ laps: 4 }) }, { arrange: stats({ laps: 5 }) }],
      ['atlas', { arrange: (game) => game.giveGroup('a', 'belem').giveGroup('a', 'sul') }, { arrange: (game) => game.giveGroup('a', 'belem').giveGroup('a', 'sul').giveGroup('a', 'brasilia') }],
      ['mesa-cheia', { players: 5 }, { players: 6 }],
      ['magnata', { arrange: (game) => game.setCash('a', 4_999_999) }, { arrange: (game) => game.setCash('a', 5_000_000) }],
      ['sem-tijolo', { arrange: stats({ buildings: 1, laps: 5 }) }, { arrange: stats({ laps: 5 }) }],
      ['primeira-vitoria', { place: 2 }, {}],
    ];
    for (const [id, almost, enough] of cases) {
      clearRecord();
      expect(names(finished('quase', almost)), id).not.toContain(id);
      expect(names(finished('agora', enough)), id).toContain(id);
    }
  });

  it('as que somam partidas chegam na conta certa', () => {
    const when: Record<string, number> = {};
    for (let i = 1; i <= 25; i++) for (const id of names(finished(`p${i}`))) when[id] = i;
    expect(when).toMatchObject({ 'cinco-vitorias': 5, veterano: 25 });
    expect(readRecord()).toMatchObject({ games: 25, wins: 25 });
  });

  it('a lista não cresce para sempre, mas as contas não se perdem', () => {
    for (let i = 1; i <= 40; i++) noteMatch(finished(`p${i}`), 'a');
    expect(readRecord().recent).toHaveLength(30);
    expect(readRecord().games).toBe(40);
  });

  it('duas pessoas da mesma mesa no mesmo navegador: a segunda não leva as conquistas da primeira', () => {
    const state = finished('um');
    expect(names(state)).toContain('primeira-vitoria');
    expect(noteMatch(state, 'b')).toEqual([]);
    expect(readRecord()).toMatchObject({ games: 1, wins: 1 });
  });

  it('quem não jogou, e a partida que não acabou, não entram', () => {
    expect(noteMatch(finished('um'), 'ninguem')).toEqual([]);
    expect(noteMatch(new TestGame().state, 'a')).toEqual([]);
    expect(readRecord().games).toBe(0);
  });

  it('um registro estragado ou inventado não derruba nada', () => {
    for (const saved of ['{', 'null', '[]', '7', '{"games":-1,"wins":"muitas","recent":[null,{"gameId":3}],"achievements":[1,"lua"]}']) {
      browserStore.set(KEY, saved);
      expect(readRecord()).toMatchObject({ games: 0, wins: 0, recent: [] });
      expect(names(finished('um'))).toContain('primeira-vitoria');
      expect(readRecord().games).toBe(1);
    }
  });

  it('não guarda o apelido de ninguém', () => {
    const state = finished('um');
    Object.values(state.players).forEach((player, i) => (player.name = `Apelido${i}`));
    noteMatch(state, 'a');
    expect(browserStore.get(KEY)).not.toContain('Apelido');
  });

  it('toda conquista é possível: aparece em partidas entre bots, ou pede várias partidas', () => {
    // As duas primeiras pedem várias partidas. A última, vencer sem construir, é rara entre bots: eles sempre constroem.
    const unlikely = ['cinco-vitorias', 'veterano', 'sem-tijolo'];
    const seen = new Set(unlikely);
    for (let seed = 1; seed <= 60 && seen.size < ACHIEVEMENTS.length; seed++) {
      // Com dois, a partida dura mais voltas; com seis, há mais trocas e hotéis.
      let { state } = new TestGame({ players: [2, 4, 6][seed % 3] });
      const rng = seededRng(seed);
      for (let i = 0; i < 4_000 && state.phase !== 'GAME_OVER'; i++) {
        const { playerId, action } = chooseBotMove(state, rng);
        ({ state } = applyAction(state, playerId, action, { rng, now: i }));
      }
      for (const me of Object.values(state.players)) {
        const standing: Standing | undefined = state.result?.standings.find(({ playerId }) => playerId === me.id);
        if (standing) for (const { id, isDone } of ACHIEVEMENTS) if (isDone({ game: state, me, standing, totals: { games: 1, wins: 1 } })) seen.add(id);
      }
    }
    expect(ACHIEVEMENTS.map(({ id }) => id).filter((id) => !seen.has(id))).toEqual([]);
  });
});
