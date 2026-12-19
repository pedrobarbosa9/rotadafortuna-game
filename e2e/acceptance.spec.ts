import { expect, test } from '@playwright/test';
import { closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

/** Os 20 passos da seção 26 da especificação, em dois navegadores isolados. */
test('cenário de aceitação: da sala ao aluguel, com recuperação após atualizar a página', async ({ browser }) => {
  const { players, seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];

  await test.step('os dois veem o mesmo tabuleiro de 40 casas', async () => {
    for (const { page } of players) await expect(page.locator('[data-casa]')).toHaveCount(40);
    await expect(first.page.getByText('Sua vez')).toBeVisible();
    await expect(second.page.getByText(`Vez de ${first.name}`, { exact: true })).toBeVisible();
    await expect(second.button('Lançar dados')).toHaveCount(0);
  });

  await test.step('o primeiro lança os dados e o peão anda nas duas telas', async () => {
    await first.roll(3, 4);
    for (const viewer of players) {
      await viewer.expectPosition(first.name, 7);
      await expect(viewer.page.locator('[data-dados="3+4"]')).toBeVisible();
    }
  });

  await test.step('compra o terreno livre e o outro vê na hora', async () => {
    await first.button('Comprar').click();
    for (const viewer of players) {
      await expect(viewer.space('rio-vermelho')).toHaveAccessibleName(new RegExp(`pertence a ${first.name}`));
      await viewer.expectCash(first.name, '1.380.000');
    }
    await first.endTurn();
  });

  await test.step('o segundo para no terreno comprado e paga aluguel', async () => {
    await second.roll(3, 4);
    for (const viewer of players) {
      await viewer.expectCash(first.name, '1.390.000');
      await viewer.expectCash(second.name, '1.490.000');
      await viewer.expectHistory(`${first.name} comprou Rio Vermelho por CR$ 120.000.`);
      await viewer.expectHistory(`${second.name} pagou CR$ 10.000 de aluguel a ${first.name} por Rio Vermelho.`);
    }
  });

  await test.step('atualizar a página devolve a participação, com patrimônio e vez', async () => {
    await second.page.reload();
    await expect(second.button('Encerrar turno')).toBeVisible();
    await second.expectCash(second.name, '1.490.000');
    await second.expectPosition(second.name, 7);
    await second.expectHistory(`${second.name} pagou CR$ 10.000 de aluguel a ${first.name} por Rio Vermelho.`);
    await second.endTurn();
    await expect(first.button('Lançar dados')).toBeEnabled();
  });
});
