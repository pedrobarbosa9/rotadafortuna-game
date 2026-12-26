import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SLOT_MS } from '../src/services/playlist';
import type * as Preferences from '../src/services/preferences';
import type * as Store from '../src/services/store';

/** Um aparelho: módulos próprios, relógio próprio e um áudio que só anota o que mandaram tocar. */
interface Device {
  /** Cada início: o arquivo, em que ponto dele e daqui a quantos segundos. */
  starts: { file: string; at: number; wait: number }[];
  stopped: () => number;
  /** Se a saída de áudio está ligada. */
  isRunning: () => boolean;
  asked: string[];
  page: EventTarget & { hidden: boolean };
  goTo: (hash: string) => void;
  set: typeof Store.setState;
  preferences: typeof Preferences;
}

const LENGTH_S = 120;
/** Quando a sala abriu, e o começo de uma vaga bem depois. */
const OPENED_AT = 1_798_000_012_345;
const SLOT_START = OPENED_AT + 7 * SLOT_MS;
let isOnline = true;

async function device(clockOffset = 0): Promise<Device> {
  vi.resetModules();
  const starts: Device['starts'] = [];
  const asked: string[] = [];
  let stopped = 0;
  let isRunning = true;
  const param = { value: 0, setValueAtTime: () => param, linearRampToValueAtTime: () => param, setTargetAtTime: () => param, cancelScheduledValues: () => param };
  class Output extends EventTarget {
    state = 'running';
    destination = {};
    get currentTime() {
      return 100;
    }
    resume = () => this.become('running');
    suspend = () => this.become('suspended');
    become(state: string) {
      this.state = state;
      isRunning = state === 'running';
      this.dispatchEvent(new Event('statechange'));
      return Promise.resolve();
    }
    createGain = () => ({ gain: param, context: this, connect: () => undefined, disconnect: () => undefined });
    createBufferSource = () => {
      const source = Object.assign(new EventTarget(), {
        buffer: null as { file: string } | null,
        connect: (next: unknown) => next,
        start: (when: number, at: number) => void starts.push({ file: source.buffer!.file, at, wait: when - 100 }),
        stop: () => void (stopped += 1),
      });
      return source;
    };
  }
  const page = Object.assign(new EventTarget(), { hidden: false, documentElement: { toggleAttribute: () => false } });
  const view = Object.assign(new EventTarget(), { location: { hash: '#/sala/ABCDEF' } });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', view);
  vi.stubGlobal('AudioContext', Output);
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = (file: string) => Promise.resolve({ file, duration: LENGTH_S });
    },
  );
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return isOnline ? Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) }) : Promise.reject(new Error('sem rede'));
  });
  const { setState } = await import('../src/services/store');
  const preferences = await import('../src/services/preferences');
  const { watchMusic } = await import('../src/services/music');
  setState({ clockOffset });
  watchMusic();
  return {
    starts,
    asked,
    page,
    preferences,
    set: setState,
    stopped: () => stopped,
    isRunning: () => isRunning,
    goTo: (hash) => {
      view.location.hash = hash;
      view.dispatchEvent(new Event('hashchange'));
    },
  };
}
const room = { code: 'ABCDEF', openedAt: OPENED_AT } as never;
const tap = (target: Device) => target.page.dispatchEvent(new Event('click'));
/** Deixa as promessas de baixar e decodificar andarem. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  isOnline = true;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('dois aparelhos na mesma sala tocam a mesma música no mesmo ponto, mesmo com um relógio errado', async () => {
  vi.setSystemTime(SLOT_START + 30_000);
  const first = await device();
  first.set({ room });
  tap(first);
  await settle();
  // O segundo entra 20 segundos depois, com o relógio adiantado em três minutos.
  vi.setSystemTime(SLOT_START + 50_000 + 180_000);
  const second = await device(-180_000);
  second.set({ room });
  tap(second);
  await settle();
  expect(first.starts).toHaveLength(1);
  expect(second.starts).toHaveLength(1);
  expect(second.starts[0]!.file).toBe(first.starts[0]!.file);
  expect(first.starts[0]!.at).toBeCloseTo(30);
  expect(second.starts[0]!.at).toBeCloseTo(50);
});

it('nada é baixado na tela inicial, no convite, no silêncio ou com a página escondida', async () => {
  vi.setSystemTime(SLOT_START + 10_000);
  const { asked, set, goTo, page, preferences, starts, stopped } = await device();
  const quiet = async () => {
    page.dispatchEvent(new Event('click'));
    await settle();
    expect(asked).toEqual([]);
  };
  // Com o endereço de um convite aberto, mas ainda sem lugar na sala.
  await quiet();
  goTo('');
  set({ room });
  await quiet();
  preferences.setPreferences({ muted: true });
  goTo('#/sala/ABCDEF');
  await quiet();
  page.hidden = true;
  preferences.setPreferences({ muted: false });
  await quiet();
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect(starts).toHaveLength(1);
  preferences.toggleMuted();
  expect(stopped()).toBe(1);
  // De volta, no ponto em que os outros estão, e não no começo.
  vi.setSystemTime(SLOT_START + 40_000);
  preferences.toggleMuted();
  await settle();
  expect(starts.at(-1)!.at).toBeCloseTo(40);
});

it('parar e voltar com a música ainda a caminho toca uma só, e a da sala certa', async () => {
  vi.setSystemTime(SLOT_START + 10_000);
  const { set, page, preferences, starts, stopped } = await device();
  set({ room });
  page.dispatchEvent(new Event('click'));
  preferences.toggleMuted();
  preferences.toggleMuted();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  set({ room: { code: 'OUTRAS', openedAt: OPENED_AT } as never });
  await settle();
  expect(starts).toHaveLength(1);
  // Nenhuma ficou tocando sem que o botão de silenciar a alcance.
  preferences.toggleMuted();
  expect(stopped()).toBe(1);
});

it('silenciada, escondida ou fora da mesa, a saída descansa, e acorda quando volta a ser útil', async () => {
  vi.setSystemTime(SLOT_START + 10_000);
  const { set, goTo, page, preferences, isRunning } = await device();
  set({ room });
  page.dispatchEvent(new Event('click'));
  await settle();
  preferences.toggleMuted();
  // O último som ainda está acabando.
  expect(isRunning()).toBe(true);
  await vi.advanceTimersByTimeAsync(4_000);
  expect(isRunning()).toBe(false);
  preferences.toggleMuted();
  expect(isRunning()).toBe(true);
  goTo('');
  await vi.advanceTimersByTimeAsync(4_000);
  expect(isRunning()).toBe(false);
  goTo('#/sala/ABCDEF');
  expect(isRunning()).toBe(true);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(isRunning()).toBe(false);
});

it('quem abre a sala ouve a primeira música do começo, a qualquer hora e com o relógio do aparelho atrasado', async () => {
  // Antes, uma em cada cinco salas abria no silêncio entre duas músicas, e as outras no meio de uma.
  for (const minute of [0, 1.9, 2.2, 7.7]) {
    const openedAt = OPENED_AT + minute * 60_000;
    vi.setSystemTime(openedAt - 3);
    const { set, page, starts } = await device();
    set({ room: { code: 'ABCDEF', openedAt } as never });
    page.dispatchEvent(new Event('click'));
    await settle();
    expect(starts).toHaveLength(1);
    expect(starts[0]!.at).toBe(0);
  }
});

it('sozinho, a lição não abre sempre com a mesma música, e abre do começo', async () => {
  const openers = new Set<string>();
  for (let i = 0; i < 12; i++) {
    vi.setSystemTime(OPENED_AT + i * 3_600_123);
    const { set, page, starts } = await device();
    set({ local: { kind: 'lesson', playerId: 'a', openedAt: Date.now() } });
    page.dispatchEvent(new Event('click'));
    await settle();
    expect(starts).toHaveLength(1);
    expect(starts[0]!.at).toBe(0);
    openers.add(starts[0]!.file);
  }
  expect(openers.size).toBeGreaterThan(2);
});

it('a próxima é buscada antes da hora e começa junto com a vaga', async () => {
  vi.setSystemTime(SLOT_START + 1_000);
  const { starts, set } = await device();
  set({ room });
  window.dispatchEvent(new Event('hashchange'));
  await settle();
  await vi.advanceTimersByTimeAsync(SLOT_MS - 13_000);
  expect(starts).toHaveLength(2);
  expect(starts[1]).toMatchObject({ at: 0 });
  expect(starts[1]!.wait).toBeCloseTo(12);
  expect(starts[1]!.file).not.toBe(starts[0]!.file);
});

it('no fim da vaga ou sem rede, fica em silêncio e a próxima toca', async () => {
  vi.setSystemTime(SLOT_START + 115_000);
  const { starts, asked, set } = await device();
  set({ room });
  window.dispatchEvent(new Event('hashchange'));
  await settle();
  // Faltavam cinco segundos de música: ouvir só o fim seria estranho, e baixá-la para isso, um desperdício.
  expect(starts).toHaveLength(0);
  expect(asked).toEqual([]);
  isOnline = false;
  await vi.advanceTimersByTimeAsync(SLOT_MS);
  expect(starts).toHaveLength(0);
  isOnline = true;
  await vi.advanceTimersByTimeAsync(SLOT_MS);
  expect(starts).toHaveLength(1);
});

it('ligar só a música não traz o som de volta, e o botão devolve o que a pessoa tinha', async () => {
  const { preferences } = await device();
  const now = () => (({ sound, music, muted }) => ({ sound, music, muted }))(preferences.getPreferences());
  expect(now()).toEqual({ sound: true, music: true, muted: false });
  preferences.toggleMuted();
  preferences.setAudible('music', true);
  expect(now()).toEqual({ sound: false, music: true, muted: false });
  preferences.toggleMuted();
  preferences.toggleMuted();
  expect(now()).toEqual({ sound: false, music: true, muted: false });
  preferences.setAudible('music', false);
  preferences.toggleMuted();
  expect(now()).toEqual({ sound: true, music: true, muted: false });
});

it('toda música tem um nome para mostrar', async () => {
  await device();
  const { TRACK_NAMES } = await import('../src/services/music');
  const files = Object.keys(import.meta.glob('../src/assets/musicas/*/*.mp3')).map((path) => path.split('/').at(-1)!.replace('.mp3', ''));
  expect(files.sort()).toEqual(Object.keys(TRACK_NAMES).sort());
});
