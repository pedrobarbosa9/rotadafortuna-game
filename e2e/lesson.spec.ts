import { devices, expect, test, type Page } from '@playwright/test';

const { defaultBrowserType: _, ...PHONE } = devices['Pixel 7'];

async function doStep(page: Page, step: number, act: () => Promise<void>): Promise<void> {
  await expect(page.locator(`[data-licao-passo="${step}"]`)).toBeVisible();
  // Espera a cena acabar: só então o passo pede a jogada.
  await expect(page.locator('html')).toHaveAttribute('data-licao', /.+/, { timeout: 30_000 });
  await act();
}

const click = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).click();

async function takeLesson(page: Page, build: () => Promise<void>): Promise<void> {
  await page.goto('/');
  await click(page, 'Aprender jogando');
  await doStep(page, 0, () => click(page, 'Lançar dados'));
  await doStep(page, 1, async () => {
    // Fora do roteiro, nada acontece, e a lição diz por quê.
    await click(page, 'Recusar');
    await expect(page.getByText('Nesta lição, siga o passo indicado.')).toBeVisible();
    await click(page, 'Comprar');
  });
  await doStep(page, 2, build);
  await doStep(page, 3, () => click(page, 'Encerrar turno'));
  await doStep(page, 4, () => click(page, 'Lançar dados'));
  await doStep(page, 5, () => click(page, 'Encerrar turno'));
  await doStep(page, 6, () => click(page, 'Lançar dados'));
  await click(page, 'Entendi');
  await doStep(page, 7, () => click(page, /^Pagar/));
  await expect(page.getByText('Lição completa')).toBeVisible({ timeout: 30_000 });
}

test('aprender jogando: do primeiro lance à fiança, mesmo com o servidor fora do ar', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Criar partida' })).toBeEnabled();
  await takeLesson(page, async () => {
    await page.context().setOffline(true);
    await page.screenshot({ path: test.info().outputPath('licao.png') });
    await click(page, /^Umarizal aluguel/);
    await click(page, /^Construir casa/);
    await click(page, 'Fechar');
  });
  await page.context().setOffline(false);
  await click(page, 'Criar uma partida');
  await expect(page.getByRole('button', { name: 'Criar partida' })).toBeVisible();
});

test.describe('no celular', () => {
  test.use(PHONE);
  test('a lição cabe na tela, e se pode sair dela a qualquer momento', async ({ page }) => {
    await takeLesson(page, async () => {
      await click(page, 'Administrar');
      await click(page, /^Umarizal aluguel/);
      await click(page, /^Construir casa/);
      await page.getByRole('dialog').last().getByRole('button', { name: 'Fechar' }).click();
      await page.getByRole('dialog').last().getByRole('button', { name: 'Fechar' }).click();
    });
    await click(page, 'Repetir a lição');
    await expect(page.locator('[data-licao-passo="0"]')).toBeVisible();
    for (const name of ['Você', 'Saci']) await expect(page.locator(`[data-peao="${name}"]`)).toHaveAttribute('data-posicao', '0');
    await page.waitForTimeout(700);
    await page.screenshot({ path: test.info().outputPath('licao-celular.png') });
    await click(page, 'Sala');
    await click(page, 'Sair da lição');
    await expect(page.getByRole('button', { name: 'Criar partida' })).toBeVisible();
  });
});
