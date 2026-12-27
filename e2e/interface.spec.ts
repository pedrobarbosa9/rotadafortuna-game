import { devices, expect, test } from '@playwright/test';
import { closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const phone = devices['Pixel 7'];

test('joga um turno pelo celular, sem rolagem lateral', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [phone, phone]);
  const first = seats[0]!;
  await first.roll(3, 4);
  await first.button('Comprar').click();
  await first.button('Encerrar turno').waitFor();

  const overflow = await first.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await first.button('Ampliar o tabuleiro').click();
  await expect(first.space('rio-vermelho').getByText('Rio Vermelho')).toBeInViewport();
  await first.button('Títulos').click();
  await expect(first.page.getByRole('dialog', { name: 'Meus títulos' }).getByText('Rio Vermelho')).toBeVisible();
});

test('abre e fecha um título só com o teclado', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const { page } = seats[0]!;
  const tile = seats[0]!.space('urca');
  await tile.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Urca' });
  await expect(dialog).toContainText('CR$ 360.000');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(tile).toBeFocused();
});

test('com movimento reduzido, "Confirmar?" troca de lugar com o texto do botão sem os dois se sobreporem', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [{ reducedMotion: 'reduce' }, { reducedMotion: 'reduce' }]);
  const debtor = seats[0]!;
  await arrange({
    players: { [debtor.name]: { cash: 20_000, position: 35 } },
    properties: { barra: { owner: debtor.name }, 'asa-sul': { owner: debtor.name } },
  });
  await debtor.roll(1, 2);
  const option = debtor.button(/^Hipotecar Barra/);
  await expect(option).toBeEnabled();
  const seen = await option.evaluate(async (button: HTMLButtonElement) => {
    button.click();
    await new Promise(requestAnimationFrame);
    return { text: button.innerText.trim(), transitions: button.getAnimations({ subtree: true }).length };
  });
  expect(seen).toEqual({ text: 'Confirmar?', transitions: 0 });
});

test('com movimento reduzido, o peão chega sem passar casa a casa', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [{ reducedMotion: 'reduce' }, { reducedMotion: 'reduce' }]);
  const first = seats[0]!;
  await first.roll(6, 4);
  await first.expectPosition(first.name, 10);
  await expect(first.button('Encerrar turno')).toBeVisible({ timeout: 3_000 });
});

test('com a mesa parada, nada se anima para sempre nem fora da placa de vídeo', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const { page } = seats[0]!;
  await expect(page.locator('.peao-da-vez')).toBeVisible();
  // O peão da vez balança um pouco e descansa. Uma animação sem fim, ou em um SVG, gasta bateria enquanto a pessoa pensa.
  const running = await page.evaluate(() =>
    document.getAnimations().map(({ effect }) => {
      const { target } = effect as KeyframeEffect;
      return { isEndless: effect!.getComputedTiming().endTime === Infinity, isDrawing: target instanceof SVGElement };
    }),
  );
  expect(running.length).toBeGreaterThan(0);
  expect(running.filter(({ isEndless, isDrawing }) => isEndless || isDrawing)).toEqual([]);
});

test('nenhuma tela registra erro no console', async ({ browser }) => {
  const errors: string[] = [];
  const { players, seats } = await startTable(browser, ['Ana', 'Bia']);
  for (const { page } of players) {
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    await page.reload();
    await page.getByRole('region', { name: 'Tabuleiro' }).waitFor();
  }
  await seats[0]!.roll(6, 4);
  await seats[0]!.endTurn();
  await expect(seats[1]!.button('Lançar dados')).toBeVisible();
  expect(errors).toEqual([]);
});

test('o aluguel sai do peão de quem paga, voa até o cartão do dono e não deixa nada para trás', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [{}, { reducedMotion: 'reduce' }]);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({ players: { [a.name]: { position: 0 } }, properties: { umarizal: { owner: b.name, level: 3 }, 'cidade-velha': { owner: b.name, level: 3 } } });
  for (const { page } of [a, b]) {
    await page.evaluate(() => {
      const seen = window as unknown as { notes: number };
      seen.notes = 0;
      new MutationObserver((changes) => {
        for (const node of changes.flatMap(({ addedNodes }) => [...addedNodes])) if (node instanceof HTMLElement && node.className === 'cedulas') seen.notes += node.childElementCount;
      }).observe(document.body, { childList: true });
    });
  }
  const notes = (page: typeof a.page): Promise<number> => page.evaluate(() => (window as unknown as { notes: number }).notes);
  await a.roll(1, 2);
  await expect(a.button('Encerrar turno')).toBeVisible();
  await expect(b.page.getByText('pagou aluguel a você')).toBeVisible();
  // Quem pediu menos movimento só vê o valor. Quem é quem na mesa foi sorteado.
  const still = await b.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [moving, calm] = still ? [a, b] : [b, a];
  expect(await notes(moving.page)).toBeGreaterThan(1);
  expect(await notes(calm.page)).toBe(0);
  for (const { page } of [a, b]) await expect(page.locator('.cedulas')).toHaveCount(0);
});
