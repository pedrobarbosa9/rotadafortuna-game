import { devices, expect, test } from '@playwright/test';
import { closeAll, nextDice, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

test('meta de patrimônio: a mesa vê quem chegou, tem uma volta para reagir, e a partida acaba', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [{}, devices['Galaxy S9+']], (host) =>
    // Na Clássica, o dobro do dinheiro inicial.
    host.page.getByRole('button', { name: '3 milhões' }).first().click(),
  );
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({ players: { [first.name]: { cash: 2_950_000, position: 0 } } });
  const cardOf = (name: string) => second.page.locator(`[data-jogador="${name}"]`);
  await expect(cardOf(first.name)).toHaveAccessibleName(/98% da meta/);

  // Casa 6, a Restituição: mais 80 mil.
  await nextDice(2, 4);
  await first.button('Lançar dados').click();
  await expect(second.page.getByText(`${first.name} chegou à meta! Vence se começar a próxima vez com ela.`)).toBeVisible();
  await expect(first.page.getByText(/^Você chegou à meta de CR\$\s3\.000\.000!/)).toBeVisible();
  await expect(cardOf(first.name)).toHaveAccessibleName(/na meta/);
  await cardOf(first.name).click();
  await expect(second.page.getByRole('dialog', { name: first.name })).toContainText('vence se começar a próxima vez com ela');
  await second.page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await first.endTurn();

  await second.roll(4, 6);
  await second.endTurn();
  for (const { page } of [first, second]) {
    await expect(page.getByText('Foi a primeira pessoa a começar a vez na meta de patrimônio.', { exact: false })).toBeVisible({ timeout: 15_000 });
  }
  await expect(first.page.getByText('Você venceu!')).toBeVisible();
});
