import { createGame, createRuleset, DEFAULT_SETTINGS } from '@rota/game-engine';
import type { GameEvent, GameEventBody, GameView } from '@rota/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SOUNDS, soundAfter, soundOf } from '../src/services/sound';

const players = [
  { id: 'a', name: 'Ana', color: 'coral' as never, pawn: 'jangada' as never },
  { id: 'b', name: 'Bia', color: 'azul' as never, pawn: 'jangada' as never },
];
const { state } = createGame(
  { id: 'g', ruleset: createRuleset(DEFAULT_SETTINGS.rules), timeLimitMs: null, worthGoal: null, players },
  { rng: { int: () => 0 }, now: 0 },
);
const view = state as unknown as GameView;
const me = state.currentPlayerId;
const other = me === 'a' ? 'b' : 'a';
const debt = { debtorId: me } as GameView['debts'][number];

describe('o que soa', () => {
  it('só a minha vez, e uma vez só', () => {
    expect(soundAfter({ ...view, currentPlayerId: other }, view, me)).toBe('vez');
    expect(soundAfter(null, view, me)).toBe('vez');
    expect(soundAfter(view, { ...view, version: 9 }, me)).toBeNull();
    expect(soundAfter({ ...view, currentPlayerId: other }, view, other)).toBeNull();
  });

  it('leilão para todos ao começar; dívida só para quem deve', () => {
    const auction = { ...view, phase: 'AUCTION', auction: {} as GameView['auction'] } as GameView;
    expect(soundAfter(view, auction, other)).toBe('leilao');
    expect(soundAfter(auction, { ...auction, version: 9 }, other)).toBeNull();
    const owing = { ...view, phase: 'DEBT_RESOLUTION', debts: [debt] } as GameView;
    expect(soundAfter(view, owing, me)).toBe('divida');
    expect(soundAfter(view, owing, other)).toBeNull();
  });

  it('o dinheiro soa só para quem o recebe ou perde; o resto, para a mesa toda', () => {
    const of = (body: GameEventBody, id: string) => soundOf({ ...body, seq: 1, at: 0 } as GameEvent, id);
    const rent: GameEventBody = { type: 'MONEY', from: 'a', to: 'b', amount: 10_000, reason: 'RENT', propertyId: 'urca' };
    expect([of(rent, 'a'), of(rent, 'b'), of(rent, 'c')]).toEqual(['paga', 'recebe', null]);
    // A compra já tem o som dela: o dinheiro que sai junto não soa por cima.
    expect(of({ type: 'MONEY', from: 'a', to: 'BANK', amount: 10_000, reason: 'PURCHASE', propertyId: 'urca' }, 'a')).toBeNull();
    expect(of({ type: 'PROPERTY_BOUGHT', playerId: 'a', propertyId: 'urca', price: 10_000 }, 'c')).toBe('compra');
    const over = { type: 'GAME_OVER', result: { winnerId: 'a', reason: 'AGREEMENT', standings: [] } } as GameEventBody;
    expect([of(over, 'a'), of(over, 'b')]).toEqual(['vitoria', 'fim']);
    expect(of({ type: 'TURN_STARTED', playerId: 'a', turn: 2 }, 'a')).toBeNull();
    const trade = { id: 't', fromId: 'b', toId: 'a' } as never;
    expect([of({ type: 'TRADE_PROPOSED', trade }, 'a'), of({ type: 'TRADE_PROPOSED', trade }, 'b'), of({ type: 'TRADE_PROPOSED', trade }, 'c')]).toEqual(['proposta', null, null]);
    // Umas quatro por partida, e qualquer um pode parar ali. A sorteada, de antes, mudava de lugar mais de vinte vezes.
    expect([of({ type: 'PARTY_STARTED', playerId: 'a', propertyId: 'urca' }, 'c'), of({ type: 'FESTIVAL_STARTED', groupId: 'salvador', turns: 8 }, 'a')]).toEqual(['festa', null]);
    expect(new Set(SOUNDS).size).toBe(SOUNDS.length);
  });
});

describe('o exemplo de quem liga o som', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('espera a saída de áudio acordar, em vez de se perder', async () => {
    vi.resetModules();
    let started = 0;
    const param = { value: 0, setValueAtTime: () => param, linearRampToValueAtTime: () => param, exponentialRampToValueAtTime: () => param };
    const node = { type: '', frequency: param, gain: param, connect: () => node, stop: () => undefined, start: () => void (started += 1) };
    vi.stubGlobal('document', { hidden: false, documentElement: { toggleAttribute: () => false } });
    vi.stubGlobal('fetch', () => Promise.reject(new Error('sem rede')));
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'suspended';
        currentTime = 0;
        destination = node;
        createOscillator = () => node;
        createGain = () => node;
        addEventListener = () => undefined;
        // Bem depois de os arquivos terem resolvido.
        resume = () => new Promise<void>((done) => setTimeout(() => {
          this.state = 'running';
          done();
        }, 30));
      },
    );
    const { sampleSound } = await import('../src/services/sound');
    await sampleSound('vez');
    expect(started).toBeGreaterThan(0);
  });
});

describe('o que se repete', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Quantas vezes o martelo toca em seis obras de `builder`, uma a cada segundo e meio, para quem está no lugar `a`. */
  async function hammers(builder: string): Promise<number> {
    vi.useFakeTimers();
    vi.resetModules();
    let started = 0;
    const param = { value: 0, setValueAtTime: () => param, linearRampToValueAtTime: () => param, exponentialRampToValueAtTime: () => param };
    const node = { type: '', frequency: param, gain: param, connect: () => node, stop: () => undefined, start: () => void (started += 1) };
    vi.stubGlobal('document', { hidden: false, documentElement: { toggleAttribute: () => false } });
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        currentTime = 0;
        destination = node;
        createOscillator = () => node;
        createGain = () => node;
        addEventListener = () => undefined;
      },
    );
    const { wakeAudio } = await import('../src/services/audio');
    const { playEvent } = await import('../src/services/sound');
    wakeAudio();
    playEvent({ type: 'BUILT', playerId: builder, propertyId: 'urca', level: 1, seq: 1, at: 0 } as GameEvent, 'a');
    const once = started;
    for (let level = 2; level <= 6; level++) {
      vi.advanceTimersByTime(1_500);
      playEvent({ type: 'BUILT', playerId: builder, propertyId: 'urca', level, seq: level, at: 0 } as GameEvent, 'a');
    }
    return started / once;
  }

  it('a obra dos outros soa uma vez por sequência; a minha responde a cada toque', async () => {
    expect(await hammers('b')).toBe(1);
    expect(await hammers('a')).toBe(6);
  });
});
