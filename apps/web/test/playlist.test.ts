import { DEFAULT_SETTINGS, createGame, createRuleset } from '@rota/game-engine';
import type { GameView } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { SLOT_MS, moodOf, slotAt, trackAt } from '../src/services/playlist';

const NOW = 1_000_000_000;
const MINUTE = 60_000;
function table(count: number, { minutes = null, worthGoal = null }: { minutes?: number | null; worthGoal?: number | null } = {}): GameView {
  const players = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: 'coral' as never, pawn: 'jangada' as never }));
  const setup = { id: 'g', ruleset: createRuleset(DEFAULT_SETTINGS.rules), timeLimitMs: minutes === null ? null : minutes * MINUTE, worthGoal, players };
  return createGame(setup, { rng: { int: () => 0 }, now: NOW }).state as unknown as GameView;
}
const withPlayer = (game: GameView, id: string, change: object): GameView => ({ ...game, players: { ...game.players, [id]: { ...game.players[id]!, ...change } } });

describe('o clima da próxima música', () => {
  it('espera no lobby e no fim; mesa durante a partida', () => {
    expect(moodOf(null, NOW)).toBe('espera');
    expect(moodOf(table(4), NOW)).toBe('mesa');
    expect(moodOf({ ...table(4), phase: 'GAME_OVER' }, NOW)).toBe('espera');
  });

  it('reta final nos últimos cinco minutos do relógio', () => {
    const game = table(4, { minutes: 30 });
    expect(moodOf(game, NOW + 24 * MINUTE)).toBe('mesa');
    expect(moodOf(game, NOW + 25 * MINUTE)).toBe('final');
  });

  it('reta final quando alguém passa de 85% da meta, e não antes', () => {
    const game = table(3, { worthGoal: 2_000_000 });
    expect(moodOf(withPlayer(game, 'p1', { cash: 1_690_000 }), NOW)).toBe('mesa');
    expect(moodOf(withPlayer(game, 'p1', { cash: 1_700_000 }), NOW)).toBe('final');
  });

  it('reta final quando três ou mais viram dois; uma partida de dois não começa nela', () => {
    expect(moodOf(table(2), NOW)).toBe('mesa');
    expect(moodOf(withPlayer(table(3), 'p2', { status: 'BANKRUPT' }), NOW)).toBe('final');
    expect(moodOf(withPlayer(table(4), 'p2', { status: 'BANKRUPT' }), NOW)).toBe('mesa');
  });
});

describe('a ordem das músicas', () => {
  const tracks = ['baiao', 'bossa', 'choro', 'ciranda', 'guitarrada', 'ijexa', 'milonga', 'samba-jazz'];
  const run = (seed: string, from = 0) => Array.from({ length: tracks.length }, (_, i) => trackAt(tracks, seed, from + i));

  it('todas tocam antes de alguma repetir, a partir de qualquer hora, e nunca a mesma duas vezes seguidas', () => {
    for (const from of [0, 5, 12_345_678]) expect(new Set(run('ABCDEF', from)).size).toBe(tracks.length);
    for (const seed of ['ABCDEF', 'XYZ123']) for (let i = 0; i < 40; i++) expect(trackAt(['a', 'b'], seed, i)).not.toBe(trackAt(['a', 'b'], seed, i + 1));
  });

  it('cada sala tem a sua ordem, mesmo com códigos parecidos', () => {
    const orders = Array.from({ length: 30 }, (_, i) => run(`ABCD${i}`).join());
    expect(new Set(orders).size).toBeGreaterThan(28);
  });

  it('nenhuma abre mais salas do que as outras, e em cada sala o tempo se divide por igual', () => {
    const rooms = 4_000;
    const openers = new Map<string, number>();
    for (let i = 0; i < rooms; i++) {
      const track = trackAt(tracks, `S${i.toString(36)}Q`, 0);
      openers.set(track, (openers.get(track) ?? 0) + 1);
    }
    expect(openers.size).toBe(tracks.length);
    for (const count of openers.values()) expect(Math.abs(count / rooms - 1 / tracks.length)).toBeLessThan(0.03);
    const plays = Array.from({ length: tracks.length * 5 }, (_, slot) => trackAt(tracks, 'ABCDEF', slot));
    for (const track of tracks) expect(plays.filter((other) => other === track)).toHaveLength(5);
  });

  it('a contagem começa quando a sala abre, e nunca antes', () => {
    expect(slotAt(NOW, NOW)).toBe(0);
    expect(slotAt(NOW - 50, NOW)).toBe(0);
    expect(slotAt(NOW + SLOT_MS - 1, NOW)).toBe(0);
    expect(slotAt(NOW + SLOT_MS, NOW)).toBe(1);
  });
});
