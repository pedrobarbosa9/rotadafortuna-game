import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const KEY = 'rota-da-fortuna:preferencias';
let saved: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  saved = new Map();
  vi.stubGlobal('document', { documentElement: { toggleAttribute: () => false } });
  const localStorage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
  vi.stubGlobal('window', { localStorage });
});
afterEach(() => vi.unstubAllGlobals());

const load = async (stored?: object) => {
  if (stored) saved.set(KEY, JSON.stringify(stored));
  return import('../src/services/preferences');
};

it('som e música vêm ligados, e o que a pessoa escolhe fica', async () => {
  const { getPreferences, setPreferences } = await load();
  expect(getPreferences()).toMatchObject({ sound: true, music: true, muted: false });
  setPreferences({ sound: false });
  vi.resetModules();
  expect((await load()).getPreferences()).toMatchObject({ sound: false, music: true });
});

it('o "sem som" guardado quando ele vinha desligado não era uma escolha; o resto era', async () => {
  const { getPreferences } = await load({ sound: false, boldPatterns: true, floor: 'liso' });
  expect(getPreferences()).toMatchObject({ sound: true, boldPatterns: true, floor: 'liso' });
});

it('quem pede ao navegador para economizar dados não recebe música sem pedir', async () => {
  vi.stubGlobal('navigator', { connection: { saveData: true } });
  expect((await load()).getPreferences()).toMatchObject({ sound: true, music: false });
});
