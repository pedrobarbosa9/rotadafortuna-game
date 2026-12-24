import { expect, test, type Page } from '@playwright/test';
import { Player, closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const hint = (page: Page, id?: string) => page.locator(id ? `[data-dica="${id}"]` : '[data-dica]');
const openDialogs = (page: Page) => page.locator('dialog[open]');

test('a dica aparece uma vez por navegador, não toma o foco e não impede a jogada', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  // Antes de haver o que explicar, nada aparece.
  await expect(hint(first.page)).toHaveCount(0);
  await first.roll(1, 2);
  await expect(hint(first.page, 'compra')).toContainText('continua livre');
  await expect(openDialogs(first.page)).toHaveCount(0);
  expect(await first.page.evaluate(() => document.activeElement?.closest('[data-dica]') === null)).toBe(true);
  // Quem não está decidindo não vê a dica do outro.
  await expect(hint(second.page)).toHaveCount(0);
  await first.button('Comprar').click();
  await expect(hint(first.page)).toHaveCount(0);
  await first.endTurn();

  await second.roll(2, 3);
  await expect(hint(second.page, 'compra')).toBeVisible();
  await second.button('Entendi').click();
  await expect(hint(second.page)).toHaveCount(0);
  await expect(second.button('Recusar')).toBeEnabled();
  await second.button('Recusar').click();
  await second.endTurn();

  await first.roll(1, 3);
  await expect(first.button('Comprar')).toBeVisible();
  await expect(hint(first.page)).toHaveCount(0);

  // Outra partida, dias depois, no mesmo navegador.
  const again = new Player('Ana', await first.page.context().newPage());
  await again.page.goto('/');
  await again.page.getByLabel('Seu apelido').fill('Ana');
  await again.button('Criar partida').click();
  const code = (await again.page.locator('[data-codigo]').getAttribute('data-codigo'))!;
  const guest = new Player('Caio', await (await browser.newContext()).newPage());
  await guest.page.goto(`/#/sala/${code}`);
  await guest.page.getByLabel('Seu apelido').fill('Caio');
  await guest.button('Entrar em partida').click();
  await again.confirm('Iniciar partida');
  await expect(again.page.locator('[data-jogador]')).toHaveCount(2);
  if ((await again.page.locator('[data-jogador]').first().getAttribute('data-jogador')) === 'Caio') {
    await guest.roll(1, 2);
    await guest.button('Comprar').click();
    await guest.endTurn();
    await again.roll(2, 3);
  } else await again.roll(1, 2);
  await expect(again.button('Comprar')).toBeVisible();
  await expect(hint(again.page)).toHaveCount(0);
});

test('dá para desligar todas as dicas, e pedi-las de volta nas regras', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.button('Com leilão').click());
  const [first, second] = [seats[0]!, seats[1]!];
  await first.roll(1, 2);
  await expect(hint(first.page, 'compra')).toContainText('vai a leilão');
  await first.button('Não mostrar dicas').click();
  await first.button('Mandar a leilão').click();
  // Quem não desligou vê a do leilão; quem desligou, não.
  await expect(hint(second.page, 'leilao')).toBeVisible();
  await expect(first.button('Sair do leilão')).toBeVisible();
  await expect(hint(first.page)).toHaveCount(0);
  await first.button('Sair do leilão').click();
  await second.button('Sair do leilão').click();
  await first.endTurn();
  await second.roll(2, 3);
  await second.button('Comprar').click();
  await second.endTurn();

  await first.page.getByRole('button', { name: /Ver as regras/ }).click();
  await first.button('Mostrar as dicas de novo').click();
  await first.button('Fechar').click();
  await first.roll(1, 3);
  await expect(hint(first.page, 'compra')).toBeVisible();
});

test('o "?" de cada painel abre pelo teclado, fecha com Esc e devolve o foco', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const first = seats[0]!;
  const check = async (topic: string, text: string): Promise<void> => {
    const help = first.page.locator(`[data-ajuda="${topic}"]`).last();
    const before = await openDialogs(first.page).count();
    await help.focus();
    await first.page.keyboard.press('Enter');
    await expect(openDialogs(first.page).last()).toContainText(text);
    await first.page.keyboard.press('Escape');
    await expect(openDialogs(first.page)).toHaveCount(before);
    await expect(help).toBeFocused();
  };
  await check('tabuleiro', 'Os peões andam no sentido horário');
  await check('vez', 'Lance os dados');
  await check('gestao', 'O banco adianta 50% do preço');
  await first.roll(1, 2);
  await check('compra', 'continua sem dono');
  await first.button('Comprar').click();
  await first.space('umarizal').click();
  await check('escritura', 'a escritura mostra todos os valores');
  await first.button('Fechar').click();
  await first.button('Negociar').click();
  await check('negociacao', 'Os dois lados precisam entregar algo');
  // A ajuda leva às regras completas, com os valores desta mesa.
  await first.page.locator('[data-ajuda="negociacao"]').click();
  await first.button('Ver todas as regras').click();
  await expect(first.page.getByRole('dialog', { name: 'Como jogar' })).toContainText('CR$ 1.500.000');
});
