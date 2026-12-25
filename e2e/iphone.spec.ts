import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { closeAll, nextDice, startTable, type Player } from './support';
import { leaveJail, playFullFlow, seatsOf, sellBuildings, settleDebt, smallTargets, tap } from './touch';

test.afterEach(({ browser }) => closeAll(browser));

const IPHONE_14 = devices['iPhone 14'];
const IPHONE_14_DEITADO = devices['iPhone 14 landscape'];
const IPHONE_SE = devices['iPhone SE (3rd gen)'];
const SCREENS: [string, BrowserContextOptions][] = [
  ['iPhone 14 em pé', IPHONE_14],
  ['iPhone 14 deitado', IPHONE_14_DEITADO],
  ['iPhone SE', IPHONE_SE],
  // 320 px: o iPhone SE original, ou um atual com o zoom da tela ligado nos Ajustes.
  ['iPhone com 320 px de largura', devices['iPhone SE']],
];

interface KeyboardWindow extends Window {
  showKeyboard(height: number, pageOffset?: number): void;
}

/**
 * Imita o teclado do iPhone. O WebKit de teste não tem um, então trocamos o que a página recebe do
 * navegador: a altura da página não muda, e só o `visualViewport` diz que uma parte ficou coberta.
 */
async function withKeyboard(browser: Browser): Promise<void> {
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      await page.addInitScript(() => {
        const real = window.visualViewport!;
        const fake = new EventTarget();
        let covered = 0;
        let offsetTop = 0;
        Object.defineProperties(fake, {
          height: { get: () => real.height - covered },
          width: { get: () => real.width },
          scale: { get: () => 1 },
          offsetTop: { get: () => offsetTop },
        });
        Object.defineProperty(window, 'visualViewport', { value: fake });
        (window as unknown as KeyboardWindow).showKeyboard = (height, pageOffset = 0) => {
          covered = height;
          offsetTop = pageOffset;
          fake.dispatchEvent(new Event('resize'));
        };
      });
      await page.reload();
      await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    }
  }
}

const keyboard = (page: Page, height: number, offset = 0): Promise<void> =>
  page.evaluate(([px, top]) => (window as unknown as KeyboardWindow).showKeyboard(px!, top), [height, offset]);

/** Inteiro dentro da parte da tela que o teclado deixou à vista, e sem nada por cima. */
async function expectAboveKeyboard(player: Player, name: string, height: number, offset = 0): Promise<void> {
  const button = player.page.getByRole('button', { name, exact: true });
  await expect
    .poll(async () => {
      const box = (await button.boundingBox())!;
      const visible = player.page.viewportSize()!.height - height;
      return box.y >= offset - 0.5 && box.y + box.height <= offset + visible + 0.5;
    }, name)
    .toBe(true);
  await button.click({ trial: true });
}

for (const [name, device] of SCREENS) {
  test(`fluxo completo só com toques: ${name}`, async ({ browser }) => {
    test.setTimeout(150_000);
    await playFullFlow(browser, device);
  });
}

test('vender construções e o grupo inteiro com hotel', ({ browser }) => sellBuildings(browser, IPHONE_SE));
test('sair da detenção com fiança, dupla e carta', ({ browser }) => leaveJail(browser, IPHONE_14_DEITADO));
test('resolver dívida até pagar, e falir', ({ browser }) => settleDebt(browser, IPHONE_SE));

// Alturas do teclado numérico com a barra de atalhos, descontadas do que o Safari deixa à vista.
for (const [name, device, height] of [
  ['iPhone 14 em pé', IPHONE_14, 336],
  ['iPhone 14 deitado', IPHONE_14_DEITADO, 206],
  ['iPhone SE', IPHONE_SE, 304],
] as const) {
  test(`lance com o teclado cobrindo a página: ${name}`, async ({ browser }) => {
    const table = await startTable(browser, ['Ana', 'Bia'], [device, device], (host) => host.chooseRule('Com leilão'));
    await withKeyboard(browser);
    const [a, b] = seatsOf(table);
    await nextDice(3, 4);
    await tap(a, 'Lançar dados');
    await tap(a, 'Mandar a leilão');
    const field = b.page.getByLabel('Outro valor, em mil');
    await field.tap();
    await field.pressSequentially('75');
    // O Safari também pode deslizar a página para mostrar o campo: a mesa acompanha.
    for (const offset of [0, 40]) {
      await keyboard(b.page, height, offset);
      await expectAboveKeyboard(b, 'Dar lance', height, offset);
    }
    await tap(b, 'Dar lance');
    // Nenhum campo continua em foco; é o que fecha o teclado no iPhone.
    await expect.poll(() => b.page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');
    await keyboard(b.page, 0);
    await expect(b.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    await expect(a.page.getByText(`Maior lance: ${b.name}`)).toBeVisible();
    await expect(b.page.getByText('Maior lance: seu')).toBeVisible();
    await tap(a, 'Sair do leilão');
    for (const player of [a, b]) await player.expectCash(b.name, '1.425.000');
  });
}

test('negociar com o teclado cobrindo a janela', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [IPHONE_14, IPHONE_14]);
  await table.arrange({ properties: { barra: { owner: 'Ana' }, urca: { owner: 'Bia' } } });
  await withKeyboard(browser);
  const [a, b] = seatsOf(table);
  await tap(a, 'Negociar');
  const dialog = a.page.getByRole('dialog', { name: 'Negociar' });
  const field = dialog.getByLabel(/Dinheiro, em mil/).first();
  await field.tap();
  await keyboard(a.page, 336);
  await expect.poll(async () => ((await field.boundingBox())!.y + (await field.boundingBox())!.height) <= 664 - 336).toBe(true);
  await field.pressSequentially('120');
  await expect(field).toHaveValue('120');
  await keyboard(a.page, 0);
  await dialog.getByRole('group', { name: 'Lado da proposta' }).getByRole('button').last().tap();
  await dialog.getByRole('checkbox').first().check();
  await expect(dialog.getByRole('button', { name: 'Enviar proposta' })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Enviar proposta' }).tap();
  // O aviso fica à frente da janela que ainda está na tela do outro lado, e some sozinho.
  await expect(a.page.getByRole('status').getByText(/Proposta enviada/)).toBeVisible();
  await tap(b, 'Ver proposta recebida');
  await b.confirm('Aceitar');
  await expect(b.page.getByRole('dialog')).toHaveCount(0);
  for (const player of [a, b]) await player.expectCash(a.name, '1.380.000');
});

test('janelas: abrem por cima, rolam por dentro e devolvem o foco a quem as abriu', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [IPHONE_14, IPHONE_14]);
  const [a] = seatsOf(table);
  for (const [button, title] of [
    ['Títulos', 'Meus títulos'],
    ['Histórico', 'Histórico'],
    ['Sala', 'Sala'],
  ] as const) {
    await tap(a, button);
    const dialog = a.page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    expect(await smallTargets(a.page), title).toEqual([]);
    // Inteira na tela, depois de terminar de subir.
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await tap(a, 'Fechar');
    await expect(a.button(button)).toBeFocused();
  }
});

test('segurar o dedo não seleciona texto, e o Safari não amplia a página ao focar um campo', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [IPHONE_14, IPHONE_14], (host) => host.chooseRule('Com leilão'));
  const [a, b] = seatsOf(table);
  await nextDice(3, 4);
  await tap(a, 'Lançar dados');
  await tap(a, 'Mandar a leilão');
  const style = (selector: string, property: string) =>
    b.page.locator(selector).first().evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
  expect(await style('main', '-webkit-user-select')).toBe('none');
  expect(await style('main button', '-webkit-user-select')).toBe('none');
  // Um campo sem seleção não aceitaria digitação em versões antigas.
  expect(await style('#lance', '-webkit-user-select')).toBe('text');
  // Abaixo de 16 px, o iOS amplia a página ao focar.
  expect(parseFloat(await style('#lance', 'font-size'))).toBeGreaterThanOrEqual(16);
  await tap(b, 'Sair do leilão');
  await tap(a, 'Sair do leilão');

  const home = await (await browser.newContext({ ...IPHONE_14, locale: 'pt-BR' })).newPage();
  await home.goto('/');
  for (const label of ['Seu apelido', 'Recebeu um convite?']) {
    const size = await home.getByLabel(label).evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    expect(size, label).toBeGreaterThanOrEqual(16);
  }
});
