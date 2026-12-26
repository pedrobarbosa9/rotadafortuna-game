import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { Player, closeAll, openLobby, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

async function allowSpectators(host: Player): Promise<void> {
  await host.button('Pode, com o link').click();
  await expect(host.button('Pode, com o link')).toHaveAttribute('aria-pressed', 'true');
}

test('quem só assiste acompanha do lobby ao fim, sem botão de jogar', async ({ browser }) => {
  let audience!: Page;
  const table = await startTable(browser, ['Ana', 'Bia'], [], async (host) => {
    await allowSpectators(host);
    const code = await host.page.locator('[data-codigo]').getAttribute('data-codigo');
    audience = await (await browser.newContext()).newPage();
    await audience.goto(`/#/assistir/${code}`);
    await expect(audience.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
    await expect(host.page.locator('[data-plateia="1"]')).toBeVisible();
  });
  const watcher = new Player('plateia', audience);
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  await expect(audience.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expect(audience.getByText('Você está assistindo.')).toBeVisible();
  await expect(first.page.getByText('1 pessoa assistindo')).toBeVisible();

  await first.roll(1, 2);
  await first.button('Comprar').click();
  await first.endTurn();
  await watcher.expectPosition(first.name, 3);
  await watcher.expectHistory(`${first.name} comprou Umarizal`);
  for (const name of ['Lançar dados', 'Negociar', 'Reagir', 'Abandonar']) await expect(watcher.button(name)).toHaveCount(0);

  // Uma queda da plateia: ela volta sozinha para a mesma mesa.
  await audience.context().setOffline(true);
  await expect(audience.getByRole('alert')).toBeVisible({ timeout: 40_000 });
  await second.roll(3, 4);
  await second.button('Comprar').click();
  await audience.context().setOffline(false);
  await watcher.expectPosition(second.name, 7);

  await second.abandon();
  await expect(audience.getByRole('heading', { name: `${first.name} venceu!` })).toBeVisible();
  await audience.getByRole('dialog').getByRole('button', { name: 'Parar de assistir' }).click();
  await expect(watcher.button('Criar partida')).toBeVisible();
  await expect(first.page.getByText('1 pessoa assistindo')).toBeHidden();
});

test('sala fechada para plateia explica, e a senha vale também para assistir', async ({ browser }) => {
  const { code, players } = await openLobby(browser, ['Ana']);
  const host = players[0]!;
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#/assistir/${code}`);
  await expect(page.getByRole('alert')).toContainText('não aceita quem só quer assistir');
  await allowSpectators(host);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();

  // Fechada de novo, quem estava assistindo sai e fica sabendo por quê.
  await host.button('Não pode').click();
  await expect(page.getByRole('alert')).toContainText('O anfitrião fechou a sala para quem só assiste.');
});

test('uma reação aparece para a mesa toda e some sozinha', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia']);
  const [ana, bia] = [players[0]!, players[1]!];
  await ana.button('Reagir').click();
  await ana.button('Boa sorte!').click();
  for (const { page } of players) await expect(page.locator('[data-jogador="Ana"] [data-reacao="boaSorte"]')).toBeVisible();
  await bia.page.screenshot({ path: test.info().outputPath('reacao.png') });
  await expect(bia.page.locator('[data-anuncios]').first()).toContainText('Ana: Boa sorte!');
  await expect(ana.page.getByRole('dialog', { name: 'Reagir' })).toBeHidden();
  await expect(bia.page.locator('[data-reacao]')).toHaveCount(0, { timeout: 7_000 });
  await bia.button('Reagir').click();
  await bia.button('risada').click();
  await expect(ana.page.locator('[data-jogador="Bia"] [data-reacao="risada"]')).toBeVisible();
});

test('a partida terminada pode ser revista, salva em arquivo e aberta de novo sem servidor', async ({ browser }) => {
  const { players, seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await first.roll(1, 2);
  await first.button('Comprar').click();
  await first.endTurn();
  await second.roll(1, 2);
  await second.abandon();
  const { page } = first;
  await expect(page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();

  // O patrimônio ao longo da partida: comprar não empobrece, e quem saiu não vale mais nada.
  await first.button('Ver a fortuna turno a turno').click();
  const worth = page.getByRole('list', { name: 'Patrimônio nesta jogada' });
  await expect(worth.getByRole('listitem').filter({ hasText: second.name })).toContainText('Fora');
  const moment = page.getByRole('slider', { name: 'Momento da partida' });
  await moment.press('Home');
  await expect(worth.getByText('1,5 mi')).toHaveCount(2);
  await expect(moment).toHaveAttribute('aria-valuetext', 'Turno 1 de 2');
  const ranking = page.getByRole('region', { name: 'Os títulos que mais renderam' }).getByRole('listitem');
  await expect(ranking).toHaveCount(1);
  await expect(ranking).toContainText(`1 aluguel para ${first.name}`);
  // Tocar o gráfico leva àquele ponto, e o controle vai junto.
  const chart = page.getByRole('img', { name: /^Patrimônio de cada pessoa/ });
  const { width, height } = (await chart.boundingBox())!;
  await chart.click({ position: { x: width * 0.85, y: height / 2 } });
  await expect(moment).toHaveAttribute('aria-valuetext', 'Turno 2 de 2');

  await first.button('Rever a partida').click();
  await expect(page.getByRole('region', { name: 'Controles do replay' })).toBeVisible();
  await first.expectPosition(first.name, 0);
  await expect(page.getByRole('list', { name: 'Patrimônio nesta jogada' })).toBeVisible();
  await first.button('Gráfico do patrimônio').click();
  await expect(page.getByRole('list', { name: 'Patrimônio nesta jogada' })).toBeHidden();
  await first.button('Próxima jogada').click();
  await first.expectPosition(first.name, 3);
  await page.screenshot({ path: test.info().outputPath('replay.png') });
  await first.button('Próxima jogada').click();
  await expect(page.locator('[data-casa="umarizal"]')).toHaveAttribute('aria-label', new RegExp(first.name));
  await first.button('Turno anterior').click();
  await first.expectPosition(first.name, 0);
  await first.button(/^Velocidade/).click();
  await first.button(/^Velocidade/).click();
  await first.button('Tocar').click();
  await expect(page.getByText(`Fim: venceu ${first.name}`)).toBeVisible({ timeout: 20_000 });
  // Quem saiu não tem mais peão na mesa, mas a jogada está no histórico.
  await first.expectHistory(`${second.name} lançou os dados: 1 + 2.`);

  const download = page.waitForEvent('download');
  await first.fromMenu('Salvar arquivo');
  const file = await readFile(await (await download).path());
  expect(JSON.parse(file.toString())).toMatchObject({ format: 'rota-da-fortuna/replay' });

  // De volta à sala, com o lugar guardado: ninguém ficou sabendo de uma queda.
  await first.button('Fechar').click();
  await first.button('Sair do replay').click();
  await expect(page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
  expect(players).toHaveLength(2);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/#/replay');
  await visitor.getByLabel('Arquivo do replay').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":1}') });
  await expect(visitor.getByRole('alert')).toContainText('não é um replay');
  await visitor.context().setOffline(true);
  await visitor.getByLabel('Arquivo do replay').setInputFiles({ name: 'partida.json', mimeType: 'application/json', buffer: file });
  await expect(visitor.getByRole('region', { name: 'Controles do replay' })).toBeVisible();
  await expect(visitor.getByRole('alert')).toHaveCount(0);
  await visitor.getByRole('slider', { name: 'Jogada' }).press('End');
  await expect(visitor.getByText(`Fim: venceu ${first.name}`)).toBeVisible();
});

test('sem conseguir baixar o leitor de arquivos, a página diz o que fazer', async ({ browser }) => {
  // Com service worker ele já está guardado. Pela rede local, sem https, não há um.
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  await page.route(/\/assets\/replay.*\.js$/, (route) => route.abort());
  await page.goto('/#/replay');
  await page.getByLabel('Arquivo do replay').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByRole('alert')).toHaveText('Não deu para preparar a leitura do arquivo. Confira a internet, recarregue a página e tente de novo.');
  await expect(page.getByRole('button', { name: 'Escolher arquivo' })).toBeEnabled();
});

test('o resultado vira imagem e texto, sem o código da sala', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia'], [{ permissions: ['clipboard-read', 'clipboard-write'] }, { permissions: ['clipboard-read', 'clipboard-write'] }]);
  const [first, second] = [seats[0]!, seats[1]!];
  await second.abandon();
  await first.button('Compartilhar resultado').click();
  const dialog = first.page.getByRole('dialog', { name: 'Compartilhar resultado' });
  await expect(dialog.locator('canvas[data-pronta="true"]')).toBeVisible();
  // Uma imagem de verdade, e não um retângulo em branco.
  const tones = await dialog.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
    return seen.size;
  });
  expect(tones).toBeGreaterThan(5);
  await first.page.screenshot({ path: test.info().outputPath('resultado.png') });
  await dialog.getByRole('button', { name: 'Copiar texto' }).click();
  const text = await first.page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain(`${first.name} venceu!`);
  expect(text).not.toContain(code);
});
