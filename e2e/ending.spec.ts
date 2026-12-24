import { devices, expect, test } from '@playwright/test';
import { closeAll, startTable, type Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const propose = async (player: Player): Promise<void> => {
  await player.button('Encerrar por acordo').click();
  const dialog = player.page.getByRole('dialog', { name: 'Propor o fim da partida?' });
  await expect(dialog).toContainText(/Você está em \dº de 3, com CR\$/);
  await dialog.getByRole('button', { name: 'Propor à mesa' }).click();
};
/** O segundo toque confirma, e um clique duplo acidental não conta. */
const agree = async (player: Player): Promise<void> => {
  await player.button('Concordar').click();
  await player.page.waitForTimeout(400);
  await player.button('Confirmar?').click();
};

test('encerrar por acordo: basta um querer continuar; com todos de acordo, vence quem tem mais', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], [{}, {}, devices['Galaxy S9+']]);
  const [ana, bia, caio] = table.players as [Player, Player, Player];
  await table.arrange({ properties: { urca: { owner: 'Bia' } } });

  await propose(ana);
  await expect(bia.page.getByText('Ana propõe encerrar a partida')).toBeVisible();
  await bia.page.screenshot({ path: test.info().outputPath('proposta.png') });
  await expect(ana.page.getByText(/^Para encerrar a partida, falta a resposta de (Bia e Caio|Caio e Bia)\.$/)).toBeVisible();
  await agree(bia);
  await expect(ana.page.getByText('falta a resposta de Caio.')).toBeVisible();
  // No celular a proposta fica acima da decisão, e abre em uma janela.
  await caio.button('Encerrar a partida? Responder').click();
  await caio.page.screenshot({ path: test.info().outputPath('proposta-celular.png') });
  await caio.button('Continuar jogando').click();
  await expect(caio.page.getByRole('dialog')).toHaveCount(0);
  await ana.expectHistory('Caio prefere continuar jogando.');
  await expect(ana.page.getByRole('button', { name: /^A mesa acabou de decidir continuar/ })).toBeDisabled();

  // Uma volta depois, dá para propor de novo.
  for (const seat of table.seats) {
    await seat.roll(4, 6);
    await seat.endTurn();
  }
  await propose(bia);
  await agree(ana);
  await caio.button('Encerrar a partida? Responder').click();
  await agree(caio);
  for (const { page } of [ana, caio]) await expect(page.getByRole('heading', { name: 'Bia venceu!' })).toBeVisible();
  await expect(bia.page.getByText(/A mesa decidiu encerrar, e a fortuna foi contada/)).toBeVisible();
  await expect(bia.page.getByRole('row', { name: /1º Bia/ })).toContainText('CR$ 1.860.000');
});

test('a pergunta some se outra pessoa propõe antes, e não volta sozinha', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [ana, bia] = table.players as [Player, Player];
  await ana.button('Encerrar por acordo').click();
  const dialog = ana.page.getByRole('dialog', { name: 'Propor o fim da partida?' });
  await expect(dialog).toBeVisible();
  await bia.button('Encerrar por acordo').click();
  await bia.button('Propor à mesa').click();
  await expect(dialog).toHaveCount(0);
  await ana.button('Continuar jogando').click();
  await expect(ana.page.getByRole('button', { name: /^A mesa acabou de decidir continuar/ })).toBeDisabled();
  await expect(dialog).toHaveCount(0);
});

test('contra bots, quem decide é a pessoa', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Seu apelido').fill('Ana');
  await page.getByRole('button', { name: 'Jogar contra bots' }).click();
  await page.getByRole('button', { name: 'Encerrar por acordo' }).click();
  await page.getByRole('button', { name: 'Propor à mesa' }).click();
  await expect(page.getByRole('dialog', { name: 'Fim de partida' })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/A mesa decidiu encerrar/)).toBeVisible();
});
