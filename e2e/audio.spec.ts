import { expect, test, type Page } from '@playwright/test';
import { closeAll, nextDice, openLobby, startTable } from './support';

// Como uma pessoa que abre o jogo pela primeira vez: com som. Os outros testes rodam em silêncio.
test.use({ storageState: { cookies: [], origins: [] } });
test.afterEach(({ browser }) => closeAll(browser));

interface Heard {
  /** Toques feitos na hora, sem arquivo. */
  tones: number;
  effects: number;
  /** Cada música: quanto dura e a que hora do servidor ela começaria do zero, em segundos. */
  music: { length: number; startedAt: number }[];
  silenced: number;
}

/** Anota o que a página manda tocar. Música é o que passa de um minuto. */
const listen = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const heard: Heard = { tones: 0, effects: 0, music: [], silenced: 0 };
    Object.assign(window, { heard });
    const tone = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      heard.tones += 1;
      tone.apply(this, args);
    };
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (when = 0, at = 0) {
      const wait = Math.max(0, when - this.context.currentTime);
      if (this.buffer!.duration > 60) heard.music.push({ length: this.buffer!.duration, startedAt: Date.now() / 1_000 + wait - at });
      else heard.effects += 1;
      start.call(this, when, at);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      heard.silenced += 1;
      stop.apply(this, args);
    };
  });
const heardBy = (page: Page): Promise<Heard> => page.evaluate(() => (window as unknown as { heard: Heard }).heard);
/** Quem chega no silêncio entre duas músicas espera a próxima. */
const NEXT_TRACK = { timeout: 40_000 };

test('nada é baixado na tela inicial; na mesa o som já vem ligado, e um toque silencia de uma vez', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await listen(page);
  const files: string[] = [];
  page.on('request', (request) => void (request.url().endsWith('.mp3') && files.push(request.url())));
  await page.goto('/');
  await page.getByLabel('Seu apelido').fill('Ana');
  await page.getByRole('button', { name: 'Preferências' }).click();
  await expect(page.getByRole('switch', { name: 'Som' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Música' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Fechar' }).click();
  expect(files).toEqual([]);

  await page.getByRole('button', { name: 'Criar partida' }).click();
  await page.getByText('Código para convidar').click();
  await expect.poll(async () => (await heardBy(page)).music.length, NEXT_TRACK).toBe(1);
  // Quatorze efeitos e uma música: as outras esperam a vez delas.
  expect(new Set(files).size).toBe(15);

  await page.getByRole('button', { name: 'Silenciar' }).click();
  await expect(page.getByRole('button', { name: 'Ligar o som' })).toBeVisible();
  expect((await heardBy(page)).silenced).toBe(1);
  // A escolha fica: quem silenciou não leva um susto na volta.
  await page.reload();
  await page.getByText('Código para convidar').click();
  await expect(page.getByRole('button', { name: 'Ligar o som' })).toBeVisible();
  expect(await heardBy(page)).toEqual({ tones: 0, effects: 0, music: [], silenced: 0 });
});

test('na mesma sala, todos ouvem a mesma música no mesmo ponto, e cada um os próprios avisos', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana', 'Bia']);
  for (const { page } of players) {
    await listen(page);
    await page.reload();
    await page.getByText('Código para convidar').click();
  }
  const [ana, bia] = players.map(({ page }) => page) as [Page, Page];
  for (const page of [ana, bia]) await expect.poll(async () => (await heardBy(page)).music.length, NEXT_TRACK).toBeGreaterThan(0);
  const [first, second] = [(await heardBy(ana)).music.at(-1)!, (await heardBy(bia)).music.at(-1)!];
  expect(second.length).toBeCloseTo(first.length, 3);
  // Um eco de até um décimo de segundo passa por reverberação da sala.
  expect(Math.abs(second.startedAt - first.startedAt)).toBeLessThan(0.1);
});

test('durante a partida os efeitos tocam, e sem os arquivos o jogo faz os seus', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = seats.map(({ page }) => page) as [Page, Page];
  await listen(first);
  await listen(second);
  await second.route('**/*.mp3', (route) => route.abort());
  for (const page of [first, second]) {
    await page.reload();
    await page.getByRole('region', { name: 'Tabuleiro' }).click({ position: { x: 5, y: 5 } });
  }
  await expect.poll(() => first.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => name.includes('dados')).length)).toBe(1);
  await nextDice(1, 2);
  await seats[0]!.button('Lançar dados').click();
  await expect.poll(async () => (await heardBy(first)).effects).toBeGreaterThan(0);
  await expect.poll(async () => (await heardBy(second)).tones).toBeGreaterThan(0);
  expect(await heardBy(second)).toMatchObject({ effects: 0, music: [] });
});
