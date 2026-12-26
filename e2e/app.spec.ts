import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { blockStorage, closeAll, nextDice, openLobby, restartServer, sentNotices, startTable, type Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const ready = (page: Page): Promise<unknown> => page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
const askedCount = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { asked: number }).asked);

/**
 * O navegador dos testes não tem um serviço de push por trás. Aqui só essa parte é de mentira: a permissão e o endereço.
 * `asked` conta quantas vezes a página pediu permissão.
 */
async function fakePush(context: BrowserContext, name: string): Promise<void> {
  await context.addInitScript((endpoint) => {
    let subscription: unknown = null;
    let permission = 'default';
    const counter = window as unknown as { asked: number };
    counter.asked = 0;
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Notification.requestPermission = () => {
      counter.asked += 1;
      permission = 'granted';
      return Promise.resolve('granted');
    };
    PushManager.prototype.subscribe = function (options) {
      if (new Uint8Array(options!.applicationServerKey as ArrayBuffer).length !== 65) return Promise.reject(new Error('chave inválida'));
      subscription = {
        toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
        endpoint,
        unsubscribe: () => {
          subscription = null;
          return Promise.resolve(true);
        },
      };
      return Promise.resolve(subscription as PushSubscription);
    };
    PushManager.prototype.getSubscription = () => Promise.resolve(subscription as PushSubscription | null);
  }, `https://fcm.googleapis.com/fcm/send/${name}`);
}

const kindsFor = async (name: string): Promise<string[]> =>
  (await sentNotices()).filter(({ endpoint }) => endpoint.endsWith(`/${name}`)).map(({ kind }) => kind);

test('é instalável, abre sem rede e volta sozinho quando ela volta', async ({ page, context, request }) => {
  await page.goto('/');
  await ready(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await request.get(href!)).json()) as { name: string; display: string; icons: { src: string; sizes: string; type: string }[] };
  expect(manifest).toMatchObject({ display: 'standalone', lang: 'pt-BR' });
  for (const { src, sizes, type } of manifest.icons) {
    const icon = await request.get(src);
    expect([src, icon.status(), icon.headers()['content-type']]).toEqual([src, 200, type]);
    if (type !== 'image/png') continue;
    // Largura e altura ficam nos bytes 16 a 23 de um PNG.
    const body = await icon.body();
    expect(`${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`).toBe(sizes);
  }
  expect((await request.get('/sw.js')).headers()['cache-control']).toBe('no-cache');

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Sem conexão com o servidor. Tentando de novo');
  await page.screenshot({ path: test.info().outputPath('sem-rede.png') });
  // A lição não precisa de servidor nenhum.
  await page.getByRole('button', { name: 'Aprender jogando' }).click();
  await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await page.goBack();
  await context.setOffline(false);
  await expect(page.getByRole('alert')).toBeHidden({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Criar partida' }).click();
  await expect(page.getByLabel('Seu apelido')).toBeVisible();
});

test('a página chega comprimida, e pesa menos de 300 KB com as fontes', async ({ page }) => {
  const encodings = new Map<string, string | undefined>();
  let weight = 0;
  page.on('response', (response) => encodings.set(new URL(response.url()).pathname, response.headers()['content-encoding']));
  page.on('requestfinished', async (request) => {
    // O que o service worker guarda depois não faz ninguém esperar.
    if (request.serviceWorker() === null) weight += (await request.sizes()).responseBodySize;
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Criar partida' })).toBeVisible();
  const code = [...encodings].filter(([path]) => /^\/assets\/.*\.(js|css)$/.test(path));
  expect(code.length).toBeGreaterThanOrEqual(2);
  for (const [path, encoding] of code) expect(encoding, path).toMatch(/^(br|gzip)$/);
  expect(weight).toBeGreaterThan(100_000);
  expect(weight).toBeLessThan(300_000);
});

test('enquanto o código não chega a página já mostra a marca, e diz o que fazer se demorar', async ({ page }) => {
  let release = (): void => undefined;
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\/assets\/index.*\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Rota da Fortuna' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('abertura.png') });
  const late = page.getByText('Está demorando mais que o normal.');
  await expect(late).toBeHidden();
  await expect(late).toBeVisible({ timeout: 12_000 });
  release();
  await expect(page.getByRole('button', { name: 'Criar partida' })).toBeVisible();
  await expect(late).toHaveCount(0);
});

test('a página pede ao navegador que não a traduza: traduzida, ela mostraria saldos velhos', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
  await expect(page.locator('meta[name="google"]')).toHaveAttribute('content', 'notranslate');
});

test('quem está em uma partida reabre a página sem rede e depois retoma o lugar', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia']);
  const { page } = players[0]!;
  await ready(page);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Sem conexão');
  await page.context().setOffline(false);
  await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible({ timeout: 20_000 });
});

test.describe('jogo atualizado com a página aberta', () => {
  const OLD = '/assets/index-antigo.js';

  interface OldPage {
    page: Page;
    visits(): number;
    /** O servidor volta entregando outra versão. */
    update(): Promise<void>;
  }

  const createRoom = async (page: Page): Promise<void> => {
    await page.goto('/');
    await page.getByLabel('Seu apelido').fill('Ana');
    await page.getByRole('button', { name: 'Criar partida' }).click();
    await expect(page.locator('[data-participante="Ana"]')).toBeVisible();
  };

  /** Uma página de outra versão, já em uma sala. `sticks`: algo no caminho continua entregando a antiga. */
  const openOld = async (browser: Browser, { sticks = false, hasNoStorage = false, enter = createRoom } = {}): Promise<OldPage> => {
    // Sem service worker, para o teste poder trocar a resposta.
    const context = await browser.newContext({ serviceWorkers: 'block' });
    if (hasNoStorage) await context.addInitScript(blockStorage);
    const page = await context.newPage();
    let visits = 0;
    let isUpdated = false;
    const toOld = (html: string): string => html.replace(/\/assets\/index-[^"]+\.js/, OLD);
    await page.route(OLD, async (route) => {
      const html = await (await page.request.get('/index.html')).text();
      await route.fulfill({ response: await page.request.get(/src="(\/assets\/[^"]+\.js)"/.exec(html)![1]!) });
    });
    await page.route(
      ({ pathname }) => pathname === '/' || pathname === '/index.html',
      async (route) => {
        const isVisit = route.request().isNavigationRequest();
        if (isVisit) visits += 1;
        // Com o servidor religando, a página pergunta e não há quem responda: o navegador também veria uma falha.
        const response = await route.fetch().catch(() => null);
        if (!response) return route.abort();
        const html = await response.text();
        await route.fulfill({ response, body: !isUpdated || (isVisit && sticks) ? toOld(html) : html });
      },
    );
    await enter(page);
    return {
      page,
      visits: () => visits,
      update: async () => {
        isUpdated = true;
        await restartServer();
        await expect(page.getByRole('alert')).toBeHidden({ timeout: 15_000 });
      },
    };
  };

  test('a página se renova quando ninguém está no meio de algo, e o lugar na mesa continua', async ({ browser }) => {
    const { page, visits, update } = await openOld(browser);
    await page.getByRole('button', { name: 'QR Code' }).click();
    await update();
    await page.waitForTimeout(3_000);
    expect(visits()).toBe(1);
    await page.getByRole('button', { name: 'Fechar' }).click();
    await expect(page.getByRole('status').getByText('O jogo foi atualizado.')).toBeVisible({ timeout: 10_000 });
    expect(visits()).toBe(2);
    await expect(page.locator('[data-participante="Ana"]')).toBeVisible();
    expect(await page.locator('script[src^="/assets/"]').getAttribute('src')).not.toBe(OLD);
    // Na versão certa, outra queda não recarrega nada.
    await restartServer();
    await page.waitForTimeout(4_000);
    expect(visits()).toBe(2);
  });

  test('se a antiga insiste em voltar, avisa em vez de recarregar sem parar', async ({ browser }) => {
    const { page, visits, update } = await openOld(browser, { sticks: true });
    await update();
    await expect(page.getByRole('status').getByText(/^Há uma versão nova do jogo/)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(3_000);
    expect(visits()).toBe(2);
  });

  test('com os cookies bloqueados o lugar só existe nesta página, e ela não recarrega sozinha', async ({ browser }) => {
    const { page, visits, update } = await openOld(browser, { hasNoStorage: true });
    await update();
    await page.waitForTimeout(4_000);
    expect(visits()).toBe(1);
    await expect(page.locator('[data-participante="Ana"]')).toBeVisible();
  });

  test('quem assiste a uma sala com senha continua assistindo, em vez de parar no formulário', async ({ browser }) => {
    const { code, players } = await openLobby(browser, ['Ana']);
    const host = players[0]!;
    await host.button('Pode, com o link').click();
    await host.button('Pôr senha').click();
    await host.page.getByLabel('Senha nova').fill('mar aberto');
    await host.button('Guardar senha').click();
    await expect(host.button('Trocar senha')).toBeVisible();
    const watch = async (page: Page): Promise<void> => {
      await page.goto(`/#/assistir/${code}`);
      await page.getByLabel('Senha da sala', { exact: true }).fill('mar aberto');
      await page.getByRole('button', { name: 'Assistir' }).click();
      await expect(page.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
    };
    const { page, visits, update } = await openOld(browser, { enter: watch });
    await update();
    await page.waitForTimeout(4_000);
    expect(visits()).toBe(1);
    await expect(page.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
  });
});

test('as preferências ficam guardadas no aparelho, e o som só existe depois de ligado', async ({ page }) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { tones: number; recorded: number };
    Object.assign(counter, { tones: 0, recorded: 0 });
    const tone = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      counter.tones += 1;
      tone.apply(this, args);
    };
    const record = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      counter.recorded += 1;
      record.apply(this, args);
    };
  });
  const files: string[] = [];
  page.on('request', (request) => void (request.url().endsWith('.mp3') && files.push(request.url())));
  const recorded = (): Promise<number> => page.evaluate(() => (window as unknown as { recorded: number }).recorded);
  const tones = (): Promise<number> => page.evaluate(() => (window as unknown as { tones: number }).tones);
  await page.goto('/');
  await page.getByRole('button', { name: 'Preferências' }).click();
  const sound = page.getByRole('switch', { name: 'Som' });
  const patterns = page.getByRole('switch', { name: 'Realçar padrões' });
  await expect(sound).toHaveAttribute('aria-checked', 'false');
  // Quem não liga o som não baixa nem um arquivo.
  expect(files).toEqual([]);
  await sound.click();
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await expect.poll(recorded).toBe(1);
  expect(await tones()).toBe(0);
  expect(new Set(files).size).toBe(14);
  await patterns.click();
  await page.screenshot({ path: test.info().outputPath('preferencias.png') });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-padroes-fortes', '');
  await page.getByRole('button', { name: 'Preferências' }).click();
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-checked', 'false');
});

test('com animações rápidas a decisão chega antes, e a carta continua na tela para ser lida', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await first.button('Preferências').click();
  await first.page.getByRole('switch', { name: 'Animações rápidas' }).click();
  await first.button('Fechar').click();

  await nextDice(1, 2);
  const start = Date.now();
  await first.button('Lançar dados').click();
  await expect(first.button('Comprar')).toBeEnabled();
  // No ritmo de sempre são 2,1 segundos.
  expect(Date.now() - start).toBeLessThan(1_700);

  await first.button('Comprar').click();
  await first.endTurn();
  await nextDice(1, 1);
  await second.button('Lançar dados').click();
  const reading = first.button(`Carta de ${second.name}. Continuar`);
  await expect(reading).toBeVisible();
  await first.page.waitForTimeout(4_500);
  await expect(reading).toBeVisible();
});

test('o realce deixa o motivo dos grupos mais forte no tabuleiro', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia']);
  const { page } = players[0]!;
  const opacity = (): Promise<string> => page.locator('[data-casa] .motivo').first().evaluate((node) => getComputedStyle(node).opacity);
  const before = Number(await opacity());
  await page.getByRole('button', { name: 'Preferências' }).click();
  await page.getByRole('switch', { name: 'Realçar padrões' }).click();
  await page.keyboard.press('Escape');
  expect(Number(await opacity())).toBeGreaterThan(before + 0.4);
  await page.screenshot({ path: test.info().outputPath('padroes.png') });
});

test('os avisos só ligam com um clique, e chegam a quem não está olhando', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [], async (host) => {
    await fakePush(host.page.context(), 'ana');
    await host.page.reload();
  });
  const ana = table.players[0]!;
  const bia = table.players[1]!;
  await ready(ana.page);
  expect(await askedCount(ana.page)).toBe(0);
  await ana.button('Preferências').click();
  const notices = ana.page.getByRole('switch', { name: 'Avisar quando for minha vez' });
  await expect(notices).toBeEnabled();
  await notices.click();
  await expect(notices).toHaveAttribute('aria-checked', 'true');
  expect(await askedCount(ana.page)).toBe(1);
  await ana.page.keyboard.press('Escape');

  // A aba da Ana sai da frente: o aviso da vez dela passa a ser necessário.
  await ana.page.evaluate(() => {
    Object.defineProperty(document, 'hasFocus', { value: () => false });
    window.dispatchEvent(new Event('blur'));
  });
  if (table.seats[0] === ana) {
    await ana.roll(1, 2);
    await ana.button('Comprar').click();
    await ana.endTurn();
  }
  expect(await kindsFor('ana')).toEqual([]);
  await bia.roll(3, 4);
  await bia.button('Comprar').click();
  await bia.endTurn();
  await expect.poll(() => kindsFor('ana')).toEqual(['TURN']);

  await bia.abandon();
  await expect.poll(() => kindsFor('ana')).toEqual(['TURN', 'OVER']);
  expect(await askedCount(ana.page)).toBe(1);
});

test('no fim da partida os avisos são oferecidos, sem o navegador perguntar nada sozinho', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [], async (host) => {
    await fakePush(host.page.context(), 'fim');
    await host.page.reload();
  });
  const [ana, bia] = [table.players[0]!, table.players[1]!];
  await ready(ana.page);
  await bia.abandon();
  const offer = ana.button('Avisar quando for minha vez');
  await expect(offer).toBeVisible();
  expect(await askedCount(ana.page)).toBe(0);
  await ana.page.screenshot({ path: test.info().outputPath('oferta.png') });
  await offer.click();
  await expect(ana.page.getByText('o aviso chega quando for a sua vez')).toBeVisible();
  await expect(offer).toBeHidden();
  expect(await askedCount(ana.page)).toBe(1);
});

test('o aviso diz só o que houve, e nada a quem já está olhando', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  const versions: { registrationId: string; scopeURL?: string }[] = [];
  session.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => versions.push(...registrations));
  await session.send('ServiceWorker.enable');
  await page.goto('/');
  await ready(page);
  const { origin } = new URL(page.url());
  await expect.poll(() => versions.length).toBeGreaterThan(0);
  const { registrationId } = versions.at(-1)!;
  const deliver = (data: string): Promise<unknown> => session.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data });
  const worker = context.serviceWorkers()[0]!;
  // O Chromium dos testes recusa qualquer notificação. Vale o que o service worker pediu para mostrar.
  await worker.evaluate(() => {
    const scope = self as unknown as { registration: ServiceWorkerRegistration; shown: string[] };
    scope.shown = [];
    scope.registration.showNotification = (title, options) => {
      scope.shown.push(`${title}|${options?.body}|${options?.tag}`);
      return Promise.resolve();
    };
  });
  const shown = (): Promise<string[]> => worker.evaluate(() => (self as unknown as { shown: string[] }).shown);

  // Com o jogo na frente e em foco, a tela já mostra o que aconteceu.
  await deliver(JSON.stringify({ kind: 'TURN' }));
  await page.waitForTimeout(500);
  expect(await shown()).toEqual([]);

  // O Playwright finge foco em todas as abas: para "não estar olhando", a página do jogo precisa sair.
  await page.goto('about:blank');
  await deliver(JSON.stringify({ kind: 'algo novo' }));
  await deliver('nem JSON');
  await deliver(JSON.stringify({ kind: 'TURN' }));
  await expect.poll(shown).toEqual(['Rota da Fortuna|É sua vez.|mesa']);
  await deliver(JSON.stringify({ kind: 'AUCTION' }));
  await expect.poll(shown).toEqual(['Rota da Fortuna|É sua vez.|mesa', 'Rota da Fortuna|Um leilão começou.|mesa']);
});

test('o piso da mesa é escolha de cada aparelho, fica guardado, e um valor estranho não quebra nada', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [ana, bia] = table.players as [Player, Player];
  const floor = (player: Player): Promise<string | null> => player.page.locator('#motivo-calcada').getAttribute('width');
  const usual = await floor(ana);
  await ana.button('Preferências').click();
  const choice = ana.page.getByRole('group', { name: 'Piso da mesa' });
  await choice.getByRole('button', { name: 'Ipanema' }).click();
  await expect(choice.getByRole('button', { name: 'Ipanema' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => floor(ana)).not.toBe(usual);
  expect(await floor(bia)).toBe(usual);
  await ana.page.reload();
  await expect(ana.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  expect(await floor(ana)).not.toBe(usual);

  await ana.page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith(':preferencias'))!;
    localStorage.setItem(key, JSON.stringify({ floor: 'lua', sound: 'talvez' }));
  });
  await ana.page.reload();
  await expect(ana.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  expect(await floor(ana)).toBe(usual);
});

test('sem os arquivos de som, o jogo toca o que ele mesmo faz', async ({ page }) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { tones: number };
    counter.tones = 0;
    const { start } = OscillatorNode.prototype;
    OscillatorNode.prototype.start = function (...args) {
      counter.tones += 1;
      start.apply(this, args);
    };
  });
  await page.route('**/*.mp3', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: 'Preferências' }).click();
  await page.getByRole('switch', { name: 'Som' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { tones: number }).tones)).toBeGreaterThan(0);
});

test('a música só baixa e só toca na mesa, para quem a ligou, e para ao voltar ao início', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia']);
  const [ana, bia] = players as [Player, Player];
  const asked = { Ana: 0, Bia: 0 };
  ana.page.on('request', (request) => void (request.url().endsWith('.mp3') && (asked.Ana += 1)));
  bia.page.on('request', (request) => void (request.url().endsWith('.mp3') && (asked.Bia += 1)));
  // O tocador não fica no documento: guarda-se o último que a página mandou tocar.
  await ana.page.evaluate(() => {
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () {
      Object.assign(window, { player: this });
      return play.call(this);
    };
  });
  const state = (): Promise<{ moving: boolean; paused: boolean } | null> =>
    ana.page.evaluate(() => {
      const { player } = window as unknown as { player?: HTMLAudioElement };
      return player ? { moving: player.currentTime > 0.2, paused: player.paused } : null;
    });
  await ana.button('Preferências').click();
  const preferences = ana.page.getByRole('dialog', { name: 'Preferências' });
  const music = preferences.getByRole('switch', { name: 'Música' });
  await expect(music).toHaveAttribute('aria-checked', 'false');
  expect(asked.Ana).toBe(0);
  await music.click();
  await expect.poll(state).toEqual({ moving: true, paused: false });
  expect(asked.Bia).toBe(0);
  await music.click();
  await expect.poll(async () => (await state())?.paused).toBe(true);
  await music.click();
  await expect.poll(async () => (await state())?.paused).toBe(false);
  await preferences.getByRole('button', { name: 'Fechar' }).click();
  await ana.page.evaluate(() => (window.location.hash = ''));
  await expect.poll(async () => (await state())?.paused).toBe(true);
});
