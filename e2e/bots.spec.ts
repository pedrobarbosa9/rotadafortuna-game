import { devices, expect, test } from '@playwright/test';
import { Player, closeAll, nextDice, openLobby, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

test('uma pessoa sozinha joga com um bot: ele entra no lobby, joga a vez dele e devolve a vez', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana']);
  const ana = players[0]!;
  await expect(ana.page.getByRole('status').getByText('ou adicione um bot')).toBeVisible();
  await expect(ana.page.getByRole('group', { name: 'Ritmo dos bots' })).toHaveCount(0);
  await ana.button('Adicionar um bot').click();
  const seat = ana.page.locator('[data-participante]').nth(1);
  await expect(seat.getByText(/^Bot que (arrisca|negocia|guarda|poupa|equilibra)$/)).toBeVisible();
  const bot = (await seat.getAttribute('data-participante'))!;
  await ana.page.getByRole('group', { name: 'Ritmo dos bots' }).getByRole('button', { name: '1 s', exact: true }).click();
  await expect(ana.page.getByRole('group', { name: 'Ritmo dos bots' }).getByRole('button', { name: '1 s', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await nextDice(3, 4, 4, 6, 3, 4, 4, 6);
  await ana.button('Iniciar partida').click();
  await expect(ana.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expect(ana.page.locator(`[data-jogador="${bot}"]`).getByLabel('Bot', { exact: true })).toBeVisible();

  // Quem começa é sorteado: se for o bot, ele joga e passa a vez sem ninguém pedir.
  await ana.button('Lançar dados').click({ timeout: 20_000 });
  await expect(ana.button('Encerrar turno').or(ana.button('Comprar'))).toBeVisible();
  if (await ana.button('Comprar').isVisible()) await ana.button('Comprar').click();
  await ana.endTurn();
  await ana.expectHistory(new RegExp(`^${bot} lançou os dados`));
  await expect(ana.button('Lançar dados')).toBeVisible({ timeout: 25_000 });

  await ana.page.locator(`[data-jogador="${bot}"]`).click();
  await expect(ana.page.getByRole('dialog', { name: bot }).getByText('Sabe só o que está à vista de todos')).toBeVisible();
});

test('"Jogar contra bots" leva da tela inicial à partida em um clique, com as regras escolhidas', async ({ page }) => {
  await page.goto('/');
  const play = page.getByRole('button', { name: 'Jogar contra bots' });
  await play.click();
  await expect(page.getByText('Escolha um apelido com pelo menos 2 letras.')).toBeVisible();
  await page.getByLabel('Seu apelido').fill('Ana');
  await page.getByRole('button', { name: 'Rápida', exact: true }).click();
  await play.click();
  await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expect(page.locator('[data-jogador]')).toHaveCount(4);
  await expect(page.getByLabel('Bot', { exact: true })).toHaveCount(3);
  await expect(page.locator('[data-saldo="Ana"]')).toHaveText('CR$ 1.000.000');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Partida rápida. Ver as regras' })).toBeVisible();
});

test('com animações rápidas, "Jogar contra bots" também traz bots rápidos, e uma volta passa em segundos', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Preferências' }).click();
  await page.getByRole('switch', { name: 'Animações rápidas' }).click();
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.getByLabel('Seu apelido').fill('Ana');
  // Todos param de visita na detenção: nada a comprar nem carta a ler, só dados e peões. Sobram dados porque os bots da
  // mesa do teste anterior ainda jogam um pouco, e gastam alguns.
  await nextDice(...Array.from({ length: 40 }, (_, i) => (i % 2 ? 6 : 4)));
  await page.getByRole('button', { name: 'Jogar contra bots' }).click();
  const roll = page.getByRole('button', { name: 'Lançar dados' });
  await roll.click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Encerrar turno' }).click();
  const start = Date.now();
  await expect(page.getByText('A próxima vez é sua.')).toBeVisible({ timeout: 20_000 });
  await expect(roll).toBeVisible({ timeout: 20_000 });
  // No ritmo de sempre, três bots levariam uns 18 segundos.
  expect(Date.now() - start).toBeLessThan(14_000);
});

test('um bot joga por quem sumiu, e a pessoa retoma o lugar ao voltar', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia']);
  const [gone, stays] = [seats[0]!, seats[1]!];
  const context = gone.page.context();
  await gone.page.close();
  await expect(stays.page.getByText(`${gone.name} está sem conexão`)).toBeVisible();
  await expect(stays.button('Deixar um bot jogar')).toHaveCount(0);
  await nextDice(4, 6);
  await stays.button('Deixar um bot jogar').click({ timeout: 15_000 });
  await stays.expectHistory(`Um bot passou a jogar por ${gone.name}, até a volta.`);
  await expect(stays.page.locator(`[data-jogador="${gone.name}"]`).getByLabel('Um bot joga por esta pessoa')).toBeVisible();
  await expect(stays.button('Lançar dados')).toBeVisible({ timeout: 20_000 });

  const returned = new Player(gone.name, await context.newPage());
  await returned.page.goto(`/#/sala/${code}`);
  await returned.button(`Voltar como ${gone.name}`).click();
  await stays.expectHistory(`${gone.name} voltou e assumiu o lugar de novo.`);
  await expect(stays.page.getByLabel('Um bot joga por esta pessoa')).toHaveCount(0);

  await stays.roll(4, 6);
  await stays.endTurn();
  await expect(returned.button('Lançar dados')).toBeVisible();
  await returned.page.waitForTimeout(2_500);
  await expect(returned.button('Lançar dados')).toBeVisible();
});

for (const [format, device] of [['computador', undefined], ['celular', devices['Pixel 7']]] as const) {
  test(`o nível dos bots se escolhe no lobby, a mesa toda o vê, e sozinho dá para mudar no meio: ${format}`, async ({ browser }) => {
    const { players } = await openLobby(browser, ['Ana', 'Bia'], device ? [device, device] : []);
    const [ana, bia] = players as [Player, Player];
    const levels = (player: Player) => player.page.getByRole('group', { name: 'Nível dos bots' });
    await expect(levels(ana)).toHaveCount(0);
    await ana.button('Adicionar um bot').click();
    await expect(levels(ana).getByRole('button', { name: 'Espertos' })).toHaveAttribute('aria-pressed', 'true');
    await levels(ana).getByRole('button', { name: 'Tranquilos' }).click();
    await expect(levels(ana).getByText('Deixam passar metade das compras')).toBeVisible();
    // Quem não hospeda não escolhe, mas fica sabendo.
    await expect(levels(bia)).toHaveCount(0);
    await expect(bia.page.getByText('Bot tranquilo', { exact: true })).toBeVisible();
    await ana.page.screenshot({ path: test.info().outputPath(`nivel-${format}.png`), fullPage: true });

    await ana.confirm('Iniciar partida');
    await expect(ana.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    // Com outra pessoa à mesa, só o ritmo muda no meio da partida.
    await ana.fromMenu('Preferências');
    await expect(ana.page.getByRole('group', { name: 'Ritmo dos bots' })).toBeVisible();
    await expect(levels(ana)).toHaveCount(0);
  });
}

test('quem joga sozinho amansa os bots no meio da partida, em Preferências', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Seu apelido').fill('Ana');
  await page.getByRole('button', { name: 'Jogar contra bots' }).click();
  await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferências' }).click();
  const levels = page.getByRole('group', { name: 'Nível dos bots' });
  await expect(levels.getByRole('button', { name: 'Espertos' })).toHaveAttribute('aria-pressed', 'true');
  await levels.getByRole('button', { name: 'Tranquilos' }).click();
  await expect(levels.getByRole('button', { name: 'Tranquilos' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: test.info().outputPath('nivel-preferencias.png') });
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.locator('[data-jogador]').filter({ has: page.getByLabel('Bot', { exact: true }) }).first().click();
  await expect(page.getByRole('dialog').getByText(/^Bot tranquilo que (arrisca|negocia|guarda|poupa|equilibra)\.$/)).toBeVisible();
});
