import { expect, test } from '@playwright/test';
import { Player, closeAll, openLobby, restartServer, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

test('lobby sincroniza peça, confirmação e regras entre as telas', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana', 'Bia']);
  const [ana, bia] = [players[0]!, players[1]!];

  await bia.button('Tucano').click();
  await expect(ana.button('Tucano, escolhido por Bia')).toBeDisabled();
  await bia.button('Estou pronto').click();
  await expect(ana.page.getByText('Todo mundo pronto.')).toBeVisible();

  await ana.button('Com leilão').click();
  await expect(bia.page.getByText('Quem recusa a compra manda o título para leilão')).toBeVisible();
  await expect(bia.button('Estou pronto')).toBeVisible();
  await expect(bia.button('Tradicional')).toBeDisabled();
});

test('iniciar com alguém sem confirmar pede um segundo clique, e com todos prontos não', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana', 'Bia']);
  const [ana, bia] = [players[0]!, players[1]!];
  await ana.button('Iniciar partida').click();
  await expect(ana.button('Confirmar?')).toBeVisible();
  // Quem estava escolhendo confirma nesse meio-tempo: volta a bastar um clique.
  await bia.button('Estou pronto').click();
  await expect(ana.page.getByText('Todo mundo pronto.')).toBeVisible();
  await ana.button('Iniciar partida').click();
  for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
});

test('as regras abrem no lobby e no meio da partida, com os valores da mesa', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [], async (host) => {
    await host.button('Como jogar').click();
    await host.page.getByText('O que é hipotecar?').click();
    await expect(host.page.getByRole('dialog')).toContainText('O banco adianta 50% do preço');
    await host.button('Fechar').click();
  });
  const first = seats[0]!;
  await first.page.getByRole('button', { name: /Ver as regras/ }).click();
  await expect(first.page.getByRole('dialog', { name: 'Como jogar' })).toContainText('CR$ 1.500.000');
  await first.page.keyboard.press('Escape');
  // A mesa continua do jeito que estava.
  await expect(first.button('Lançar dados')).toBeEnabled();
});

test('entra pelo link, vê a mesa antes e é recusado quando não há vaga', async ({ browser }) => {
  const { code, players } = await openLobby(browser, ['Ana', 'Bia']);
  await players[0]!.button('2').click();

  const context = await browser.newContext();
  const visitor = new Player('Caio', await context.newPage());
  await visitor.page.goto(`/sala/${code}`);
  await expect(visitor.page.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
  await expect(visitor.page.getByText('A mesa está completa.')).toBeVisible();

  await visitor.page.goto('/sala/ZZZZZZ');
  await expect(visitor.page.getByText('Não encontramos uma sala com esse código.')).toBeVisible();
});

test('seis jogadores iniciam juntos e veem todos na mesa', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi']);
  for (const { page } of players) {
    await expect(page.locator('[data-peao]')).toHaveCount(6);
    await expect(page.locator('[data-jogador]')).toHaveCount(6);
  }
});

test('quem fecha o navegador pode voltar, e quem some pode ser removido', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];

  const context = first.page.context();
  await first.page.close();
  await expect(second.page.getByText(`${first.name} está sem conexão`)).toBeVisible();

  const returned = new Player(first.name, await context.newPage());
  await returned.page.goto(`/sala/${code}`);
  await returned.button(`Voltar como ${first.name}`).click();
  await expect(returned.button('Lançar dados')).toBeVisible();
  await expect(second.page.getByText(`${first.name} voltou para a partida.`)).toBeVisible();

  await returned.page.close();
  // Um clique só não elimina ninguém: a pergunta some sozinha, e a pessoa continua na partida.
  await second.button(`Seguir sem ${first.name}`).click({ timeout: 15_000 });
  await expect(second.button('Confirmar?')).toBeVisible();
  await expect(second.button(`Seguir sem ${first.name}`)).toBeVisible({ timeout: 10_000 });
  await second.confirm(`Seguir sem ${first.name}`);
  await expect(second.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
});

test('a partida sobrevive ao reinício do servidor', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await first.roll(3, 4);
  await first.button('Comprar').click();
  await expect(first.button('Encerrar turno')).toBeVisible();

  await restartServer();

  await expect(first.page.getByRole('alert')).toBeHidden({ timeout: 15_000 });
  await first.endTurn();
  await second.roll(3, 4);
  await second.expectCash(first.name, '1.390.000');
});

test('abrir a mesma sessão em outra aba assume o lugar', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia']);
  const first = seats[0]!;
  const tab = new Player(first.name, await first.page.context().newPage());
  await tab.page.goto(`/sala/${code}`);
  await tab.button(`Voltar como ${first.name}`).click();
  await expect(first.page.getByText('Sua partida está aberta em outro lugar')).toBeVisible();
  await expect(tab.button('Lançar dados')).toBeEnabled();
});
