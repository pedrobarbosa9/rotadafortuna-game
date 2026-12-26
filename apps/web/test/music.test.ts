import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Só o que o tocador usa de um elemento de áudio. */
class FakeAudio extends EventTarget {
  static last: FakeAudio | null = null;
  paused = true;
  preload = '';
  src = '';
  constructor() {
    super();
    FakeAudio.last = this;
  }
  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
  /** Como o navegador faz: ao acabar ou dar erro, o elemento está parado. */
  stop(event: 'ended' | 'error'): void {
    this.paused = true;
    this.dispatchEvent(new Event(event));
  }
}

let setMusic: (music: boolean) => void;
let page: EventTarget & { visibilityState: string };
const player = () => FakeAudio.last!;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeAudio.last = null;
  page = Object.assign(new EventTarget(), { visibilityState: 'visible', documentElement: { toggleAttribute: () => false } });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { hash: '#/sala/ABCDEF' } }));
  vi.stubGlobal('Audio', FakeAudio);
  const { setPreferences } = await import('../src/services/preferences');
  const { hasMusic, watchMusic } = await import('../src/services/music');
  expect(hasMusic()).toBe(true);
  watchMusic();
  setMusic = (music) => setPreferences({ music });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('nada existe antes de alguém ligar; depois toca, e para fora da mesa e com a página escondida', () => {
  page.dispatchEvent(new Event('pointerdown'));
  expect(FakeAudio.last).toBeNull();
  setMusic(true);
  expect(player().paused).toBe(false);
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  expect(player().paused).toBe(true);
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  expect(player().paused).toBe(false);
  window.location.hash = '';
  window.dispatchEvent(new Event('hashchange'));
  expect(player().paused).toBe(true);
});

it.each(['ended', 'error'] as const)('depois de "%s" há uma pausa, e então outra música', (event) => {
  setMusic(true);
  const first = player().src;
  player().stop(event);
  // Um toque na tela não fura a pausa.
  vi.advanceTimersByTime(19_000);
  page.dispatchEvent(new Event('pointerdown'));
  expect(player()).toMatchObject({ paused: true, src: first });
  vi.advanceTimersByTime(1_500);
  expect(player().paused).toBe(false);
  expect(player().src).not.toBe(first);
});

it('desligar e ligar durante a pausa toca na hora, e a pausa antiga não corta a música nova', () => {
  setMusic(true);
  const first = player().src;
  player().stop('ended');
  setMusic(false);
  setMusic(true);
  const second = player().src;
  expect(player().paused).toBe(false);
  expect(second).not.toBe(first);
  vi.advanceTimersByTime(60_000);
  expect(player().src).toBe(second);
});
