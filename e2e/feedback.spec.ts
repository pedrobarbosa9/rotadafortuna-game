import { expect, test, type Page } from '@playwright/test';
import { closeAll, nextDice, startTable, type Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

async function offer(player: Player, title: string, thousands: string): Promise<void> {
  await player.page.getByRole('button', { name: 'Negociar' }).first().click();
  const dialog = player.page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByRole('checkbox', { name: new RegExp(title) }).check();
  await dialog.getByRole('spinbutton').last().fill(thousands);
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click();
}

/** O elemento está na camada do topo e entrou nela depois da janela aberta. */
const isAboveDialog = (page: Page, text: string): Promise<boolean> =>
  page.evaluate((wanted) => {
    const notice = [...document.querySelectorAll('[popover]:popover-open')].find((item) => item.textContent?.includes(wanted));
    return notice !== undefined && document.querySelector('dialog[open]') !== null;
  }, text);

test('o motivo de uma recusa aparece à frente da janela aberta', async ({ page }) => {
  // Na lição, só a jogada pedida acontece: é a recusa mais fácil de provocar com uma janela aberta.
  await page.goto('/#/aprender');
  await page.getByRole('button', { name: /^Cidade Velha aluguel/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Hipotecar/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar?' }).click();
  const reason = 'Nesta lição, siga o passo indicado.';
  await expect(page.getByRole('status').getByText(reason)).toBeVisible();
  expect(await isAboveDialog(page, reason)).toBe(true);
});

test('quem já tem três propostas abertas sabe disso antes de montar a quarta', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const a = table.seats[0]!;
  await table.arrange({
    properties: {
      barra: { owner: a.name },
      savassi: { owner: a.name },
      urca: { owner: a.name },
      saci: { owner: a.name },
    },
  });
  for (const title of ['Barra', 'Savassi', 'Urca']) {
    await offer(a, title, '120');
    await expect(a.page.getByRole('dialog', { name: 'Negociar' })).toBeHidden();
  }
  await a.page.getByRole('button', { name: 'Negociar' }).first().click();
  const dialog = a.page.getByRole('dialog', { name: 'Negociar' });
  await expect(dialog.getByText('Você já tem 3 propostas abertas. Cancele uma para enviar outra.')).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  // Com uma a menos, a janela volta a servir.
  await a.page.getByRole('button', { name: /^Cancelar/ }).first().click();
  await a.page.getByRole('button', { name: 'Negociar' }).first().click();
  await expect(dialog.getByRole('checkbox', { name: /Saci/ })).toBeVisible();
});

test('desistir da contraproposta mantém a original; enviá-la substitui', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({ properties: { barra: { owner: a.name } } });
  await offer(a, 'Barra', '200');
  const card = b.page.getByText(`${a.name} quer negociar`);
  await expect(card).toBeVisible();

  await b.button('Contrapropor').click();
  const dialog = b.page.getByRole('dialog', { name: 'Contraproposta' });
  await dialog.getByRole('button', { name: 'Voltar' }).click();
  await expect(card).toBeVisible();

  await b.button('Contrapropor').click();
  await dialog.getByRole('spinbutton').first().fill('150');
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click();
  await expect(card).toBeHidden();
  await expect(a.page.getByText(`${b.name} quer negociar`)).toBeVisible();
  await a.button('Aceitar').click();
  for (const player of [a, b]) {
    await player.expectCash(a.name, '1.650.000');
    await player.expectCash(b.name, '1.350.000');
  }
});

test('o título da aba chama para a vez, o leilão e a proposta', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.button('Com leilão').click());
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await expect(a.page).toHaveTitle('Sua vez! Rota da Fortuna');
  await expect(b.page).toHaveTitle('Rota da Fortuna');
  await a.roll(3, 4);
  await a.button('Mandar a leilão').click();
  await expect(a.page).toHaveTitle('Leilão! Rota da Fortuna');
  await expect(b.page).toHaveTitle('Leilão! Rota da Fortuna');
  await b.page.getByLabel('Outro valor, em mil').fill('75');
  await b.button('Dar lance').click();
  await expect(b.page).toHaveTitle('Rota da Fortuna');
  await a.button('Sair do leilão').click();
  await expect(a.page).toHaveTitle('Sua vez! Rota da Fortuna');

  await table.arrange({ properties: { barra: { owner: a.name } } });
  await offer(a, 'Barra', '200');
  await expect(b.page).toHaveTitle('Proposta para você! Rota da Fortuna');
  await b.button('Recusar').click();
  await expect(b.page).toHaveTitle('Rota da Fortuna');
});

test('quem espera sabe quanto falta para a própria vez, também enquanto a mesa se mexe', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia', 'Caio']);
  const [first, second, third] = seats as [Player, Player, Player];
  await expect(second.page.getByText('A próxima vez é sua.')).toBeVisible();
  const queue = third.page.getByText('Sua vez chega em 2 turnos.');
  const before = await queue.boundingBox();
  await nextDice(1, 2);
  await first.button('Lançar dados').click();
  // Com os dados rolando, só a frase do que a pessoa faz sai da tela. A de baixo não pula.
  await expect(third.page.getByText(`${first.name} vai lançar os dados.`)).toBeHidden();
  expect(await queue.boundingBox()).toEqual(before);
  await expect(third.page.getByText(/decide se compra/)).toBeVisible();
  await expect(queue).toBeVisible();
});

test('a ciência de hipoteca precisa ser refeita quando os termos mudam', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({
    properties: { barra: { owner: b.name, mortgaged: true }, 'lago-sul': { owner: b.name, mortgaged: true } },
  });
  await a.page.getByRole('button', { name: 'Negociar' }).first().click();
  const dialog = a.page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByRole('spinbutton').first().fill('50');
  await dialog.getByRole('checkbox', { name: /Barra/ }).check();
  const aware = dialog.getByRole('checkbox', { name: /Sei que vou receber/ });
  await aware.check();
  await expect(dialog.getByRole('button', { name: 'Enviar proposta' })).toBeEnabled();
  await dialog.getByRole('checkbox', { name: /Lago Sul/ }).check();
  await expect(aware).not.toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Enviar proposta' })).toBeDisabled();
});

test('sessão assumida em outra tela bloqueia também a janela que estava aberta', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const b = table.seats[1]!;
  await b.page.getByRole('button', { name: 'Negociar' }).first().click();
  const context = await browser.newContext({ storageState: await b.page.context().storageState() });
  const other = await context.newPage();
  await other.goto(`/#/sala/${table.code}`);
  await other.getByRole('button', { name: `Voltar como ${b.name}` }).click();

  const notice = b.page.getByRole('dialog', { name: 'Partida aberta em outro lugar' });
  await expect(notice).toBeVisible();
  await b.page.keyboard.press('Escape');
  await b.page.keyboard.press('Escape');
  await expect(notice).toBeVisible();
  // Um clique de verdade só chega se nada estiver por cima.
  await notice.getByRole('button', { name: 'Jogar nesta tela' }).click();
  await expect(b.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expect(other.getByRole('dialog', { name: 'Partida aberta em outro lugar' })).toBeVisible();
});

test('quem ainda lê a carta de outra pessoa vê o leilão assim que ele abre', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [], (host) =>
    host.page.getByText('Com leilão', { exact: true }).click(),
  );
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({ players: { [a.name]: { position: 0 } }, nextCard: 'op-visita-tecnica' });
  await nextDice(1, 1);
  await a.button('Lançar dados').click();
  await a.button('Entendi').click();
  await expect(b.page.getByRole('heading', { name: 'Visita técnica' })).toBeVisible();
  await a.button('Mandar a leilão').click();
  await expect(b.button('Sair do leilão')).toBeVisible({ timeout: 1_500 });
});

test('convite copiado em localhost avisa que o link não serve para outros aparelhos', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const { page } = table.players[0]!;
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: /Copiar link/ }).first().click();
  await expect(page.getByText('este link só abre neste computador')).toBeVisible();
});

test('resposta lenta mostra que o servidor está sendo aguardado', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  // Segura as respostas do servidor como uma rede ruim faria.
  await page.routeWebSocket(/socket\.io/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => void setTimeout(() => socket.send(message), String(message).startsWith('43') ? 2_500 : 0));
  });
  await page.goto('/');
  await page.getByLabel('Seu apelido').fill('Ana');
  await page.getByRole('button', { name: 'Criar partida' }).click();
  await expect(page.getByText('Aguardando o servidor…')).toBeVisible();
  await expect(page.locator('[data-codigo]')).toBeVisible();
  await expect(page.getByText('Aguardando o servidor…')).toBeHidden();
});

test('no celular, a decisão da vez vem para a parte visível da tela', async ({ browser }) => {
  const phone = { viewport: { width: 360, height: 640 } };
  const table = await startTable(browser, ['Ana', 'Bia'], [phone, phone]);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await a.roll(3, 4);
  for (const name of ['Comprar', 'Recusar']) await expect(a.button(name)).toBeInViewport({ ratio: 1 });
  // Acima da barra do rodapé, e não atrás dela: o clique de teste falharia se algo cobrisse o botão.
  await a.button('Comprar').click({ trial: true });
  // Quem só assiste não tem a rolagem mexida.
  expect(await b.page.evaluate(() => window.scrollY)).toBe(0);
});

test('um erro que não apaga a tela também chega ao servidor, sem o código da sala e uma vez só', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia']);
  const { page } = seats[0]!;
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/client-error')) sent.push(request.postData()!);
  });
  await page.evaluate((room) => {
    // O que este teste escreve não vem de um arquivo da página. O erro de verdade traz o endereço dele na pilha.
    const ours = (message: string): Error =>
      Object.assign(new Error(message), { stack: `Error: ${message}\n at x (${location.origin}/assets/index.js:1:1)` });
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        throw ours(`falhou em ${location.href}`);
      });
    }
    void Promise.reject(ours(`promessa da sala ${room}`));
    // De uma extensão, ou de quem for: não é nosso.
    void Promise.reject(Object.assign(new Error('alheio'), { stack: 'Error: alheio\n at chrome-extension://abc/x.js:1:1' }));
    void Promise.reject('texto solto');
  }, code);
  await expect(() => expect(sent).toHaveLength(2)).toPass();
  await page.waitForTimeout(300);
  expect(sent).toHaveLength(2);
  expect(sent.join()).toContain('falhou em');
  expect(sent.join()).toContain('promessa da sala');
  expect(sent.join()).not.toContain(code);
  // A tela segue funcionando.
  await expect(seats[0]!.button('Lançar dados')).toBeVisible();
});

test('se a tela quebrar, explica, avisa o servidor e volta ao jogo ao recarregar', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const { page, name } = seats[0]!;
  // Um defeito qualquer ao desenhar: daqui em diante, escrever um valor em dinheiro falha nesta página.
  await page.evaluate(() => {
    Object.defineProperty(Intl.NumberFormat.prototype, 'format', {
      get: () => () => {
        throw new Error('defeito simulado');
      },
    });
  });
  const reported = page.waitForResponse('**/api/client-error');
  await page.locator('[data-casa="pelourinho"]').click();

  await expect(page.getByRole('heading', { name: 'Esta tela parou de funcionar' })).toBeVisible();
  const response = await reported;
  expect(response.status()).toBe(204);
  const sent = response.request().postData()!;
  expect(sent).toContain('defeito simulado');
  // Só o erro: nem quem é a pessoa, nem em que sala está.
  const code = new URL(page.url()).hash.split('/').at(-1)!;
  for (const secret of [name, code]) expect(sent).not.toContain(secret);

  await page.getByRole('button', { name: 'Recarregar a página' }).click();
  await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expect(seats[0]!.button('Lançar dados')).toBeVisible();
});
