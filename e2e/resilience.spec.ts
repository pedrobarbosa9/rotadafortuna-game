import { expect, test } from '@playwright/test';
import { Player, closeAll, nextDice, restartServer, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

test('a tela deixada para trás não toma o lugar de volta quando o servidor religa', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const b = table.seats[1]!;
  const context = await browser.newContext({ storageState: await b.page.context().storageState() });
  const current = await context.newPage();
  await current.goto(`/#/sala/${table.code}`);
  await current.getByRole('button', { name: `Voltar como ${b.name}` }).click();
  const left = b.page.getByRole('dialog', { name: 'Partida aberta em outro lugar' });
  await expect(left).toBeVisible();

  // Mais de uma vez: a ordem em que as duas voltam muda, e a de trás só ganha quando chega por último.
  for (let i = 0; i < 4; i++) {
    await restartServer();
    await expect(current.getByRole('alert')).toBeHidden({ timeout: 15_000 });
    await current.waitForTimeout(3_500);
    await expect(left).toBeVisible();
    await expect(current.getByRole('dialog', { name: 'Partida aberta em outro lugar' })).toBeHidden();
  }
  // Quem quiser voltar para a de trás ainda pode.
  await left.getByRole('button', { name: 'Jogar nesta tela' }).click();
  await expect(b.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expect(current.getByRole('dialog', { name: 'Partida aberta em outro lugar' })).toBeVisible();
});

for (const [name, block] of [
  ['bloqueado', () => {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
      });
    }
  }],
  ['cheio', () => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Quota exceeded.', 'QuotaExceededError');
    };
  }],
] as const) {
  test(`com o armazenamento do navegador ${name}, dá para jogar`, async ({ browser }) => {
    const failures: string[] = [];
    const [ana, bia] = await Promise.all(['Ana', 'Bia'].map(async (nickname) => {
      const context = await browser.newContext();
      const page = await context.newPage();
      page.on('pageerror', (error) => failures.push(error.message));
      await page.addInitScript(block);
      await page.goto('/');
      await page.getByLabel('Seu apelido').fill(nickname);
      return page;
    }));
    await ana!.getByRole('button', { name: 'Criar partida' }).click();
    const code = (await ana!.locator('[data-codigo]').getAttribute('data-codigo'))!;
    await bia!.getByLabel('Recebeu um convite?').fill(code);
    await bia!.getByRole('button', { name: 'Entrar em partida' }).click();
    await bia!.getByRole('button', { name: 'Estou pronto' }).click();
    // Antes de a confirmação chegar, iniciar pediria um segundo clique.
    await expect(ana!.getByText('Todo mundo pronto.')).toBeVisible();
    await ana!.getByRole('button', { name: 'Iniciar partida' }).click();
    for (const page of [ana!, bia!]) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    const canRoll = (): Promise<number[]> => Promise.all([ana!, bia!].map((page) => page.getByRole('button', { name: 'Lançar dados' }).count()));
    await expect.poll(async () => (await canRoll()).sort()).toEqual([0, 1]);
    expect(failures).toEqual([]);
  });
}

test('um acontecimento que esta página não sabe encenar não congela a mesa', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await b.page.routeWebSocket(/socket\.io/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      const text = String(message);
      if (!text.startsWith('42["game:update"')) return socket.send(message);
      const [event, update] = JSON.parse(text.slice(2)) as [string, { events: object[] }];
      // Como se o servidor tivesse sido atualizado com esta página aberta: um tipo novo e um bairro novo.
      const rent = { type: 'MONEY', from: a.name, to: b.name, amount: 1, reason: 'RENT', propertyId: 'bairro-do-futuro' };
      update.events.unshift(
        ...[{ type: 'EVENTO_DO_FUTURO' }, rent].map((event, i) => ({ ...event, seq: 100_000 + i, at: Date.now() })),
      );
      socket.send(`42${JSON.stringify([event, update])}`);
    });
  });
  await b.page.reload();
  await expect(b.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await nextDice(3, 4);
  await a.button('Lançar dados').click();
  await a.button('Comprar').click();
  await a.endTurn();
  await expect(b.button('Lançar dados')).toBeEnabled({ timeout: 15_000 });
});

test('a tela inicial leva de volta à mesa, e esquece a sala que não existe mais', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const { page, name } = table.seats[0]!;
  // Fechar tudo e abrir o endereço do jogo, sem o convite.
  const context = await browser.newContext({ storageState: await page.context().storageState() });
  await page.close();
  const home = await context.newPage();
  await home.goto('/');
  const back = home.getByRole('button', { name: `Voltar à sala ${table.code}` });
  await expect(back).toContainText(`como ${name}, em andamento`);
  await back.click();
  await expect(home.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  expect(new URL(home.url()).hash).toBe(`#/sala/${table.code}`);

  // Quem abandona não é mais esperado.
  await new Player(name, home).abandon();
  await expect(home.getByRole('button', { name: 'Criar partida' })).toBeVisible();
  await home.waitForTimeout(500);
  await expect(back).toBeHidden();

  // Um lugar em uma sala que o servidor já apagou some daqui também.
  await home.evaluate(() => {
    localStorage.setItem('rota-da-fortuna:sala:ZZZZZZ', JSON.stringify({ code: 'ZZZZZZ', playerId: 'x', name: 'Ana', token: 'x'.repeat(43) }));
  });
  await home.reload();
  await expect.poll(() => home.evaluate(() => localStorage.getItem('rota-da-fortuna:sala:ZZZZZZ'))).toBeNull();
});
