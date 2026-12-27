import { devices, expect, test, type BrowserContextOptions } from '@playwright/test';
import { Robot, expectAllAgree, official, seeded } from './robot';
import { closeAll, nextDice, startTable, type Player } from './support';
import { leaveJail, playFullFlow, seatsOf, sellBuildings, settleDebt, smallTargets, tap } from './touch';

test.afterEach(({ browser }) => closeAll(browser));

/** Medidas tiradas de um Galaxy A55 no Chrome: a barra do navegador já está descontada. */
const A55: BrowserContextOptions = {
  ...devices['Pixel 7'],
  viewport: { width: 384, height: 673 },
  screen: { width: 384, height: 832 },
  deviceScaleFactor: 2.8125,
};
const A55_DEITADO: BrowserContextOptions = { ...A55, viewport: { width: 832, height: 300 }, screen: { width: 832, height: 384 } };
const SCREENS: [string, BrowserContextOptions][] = [
  ['Galaxy A55 em pé', A55],
  ['Galaxy A55 deitado', A55_DEITADO],
  ['Pixel 7', devices['Pixel 7']],
  ['celular pequeno', { ...A55, viewport: { width: 360, height: 560 }, screen: { width: 360, height: 640 } }],
  ['tablet', devices['Galaxy Tab S4']],
];

for (const [name, device] of SCREENS) {
  test(`fluxo completo só com toques: ${name}`, async ({ browser }) => {
    test.setTimeout(150_000);
    await playFullFlow(browser, device);
  });
}

for (const [name, device] of SCREENS.filter(([name]) => name !== 'Pixel 7')) {
  test(`vender construções e o grupo inteiro com hotel: ${name}`, ({ browser }) => sellBuildings(browser, device));
  test(`sair da detenção com fiança, dupla e carta: ${name}`, ({ browser }) => leaveJail(browser, device));
  test(`resolver dívida até pagar, e falir: ${name}`, ({ browser }) => settleDebt(browser, device));
}

test('construir, vender, hipotecar e resgatar pelo celular', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55]);
  const [a] = seatsOf(table);
  await table.arrange({
    properties: { 'cidade-velha': { owner: a.name }, umarizal: { owner: a.name }, saci: { owner: a.name } },
  });
  const sheet = a.page.getByRole('dialog', { name: 'Meus títulos' });
  const row = (title: string) => sheet.getByRole('listitem').filter({ hasText: title });

  // Antes de lançar, o botão abre a gestão já em construir.
  await tap(a, 'Construir');
  await row('Cidade Velha').getByRole('button').tap();
  await a.expectCash(a.name, '1.450.000');
  // Construção por igual: o motivo aparece na linha, sem precisar tentar.
  await expect(row('Cidade Velha')).toContainText('Construa por igual');
  await expect(row('Cidade Velha').getByRole('button')).toBeDisabled();

  await tap(a, 'Vender');
  await row('Cidade Velha').getByRole('button').tap();
  // O primeiro toque só arma.
  await expect(row('Cidade Velha').getByRole('button')).toHaveText(/Confirmar\?/);
  await a.expectCash(a.name, '1.450.000');
  await a.page.waitForTimeout(400);
  await row('Cidade Velha').getByRole('button').tap();
  await a.expectCash(a.name, '1.475.000');

  await tap(a, 'Hipotecar');
  const mortgage = row('Saci Mobilidade').getByRole('button');
  // Toque duplo acidental não confirma.
  await mortgage.tap();
  await mortgage.tap();
  await a.expectCash(a.name, '1.475.000');
  await a.page.waitForTimeout(400);
  await mortgage.tap();
  await a.expectCash(a.name, '1.555.000');

  await tap(a, 'Resgatar');
  await row('Saci Mobilidade').getByRole('button').tap();
  await a.expectCash(a.name, '1.459.000');
  await expect(sheet).toContainText('Em caixa CR$ 1.459.000');
});

test('negociar pelo celular sem abrir o teclado', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55]);
  const [a, b] = seatsOf(table);
  await table.arrange({ properties: { barra: { owner: a.name }, urca: { owner: b.name } } });
  await tap(a, 'Negociar');
  const dialog = a.page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByRole('checkbox', { name: /Barra/ }).check();
  await dialog.getByRole('group', { name: 'Lado da proposta' }).getByRole('button').last().tap();
  await dialog.getByRole('button', { name: 'Somar CR$ 100.000' }).tap();
  await dialog.getByRole('button', { name: 'Somar CR$ 50.000' }).tap();
  expect(await smallTargets(a.page)).toEqual([]);
  // Enviar fica à vista mesmo com a lista longa.
  await expect(dialog.getByRole('button', { name: 'Enviar proposta' })).toBeInViewport({ ratio: 1 });
  // Um toque fora não joga o rascunho fora.
  await a.page.touchscreen.tap(190, 20);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Enviar proposta' }).tap();
  await expect(dialog).toBeHidden();

  await tap(b, 'Ver proposta recebida');
  await b.confirm('Aceitar');
  // Respondida a última, a janela se fecha sozinha.
  await expect(b.page.getByRole('dialog')).toHaveCount(0);
  for (const player of [a, b]) await player.expectCash(a.name, '1.650.000');
});

test('na compra, no leilão e na proposta, o nome do título abre a escritura sem sair do lugar', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [A55, A55], (host) => host.chooseRule('Com leilão'));
  const [a, b] = [seats[0]!, seats[1]!];
  await arrange({ players: { [a.name]: { position: 0 } }, properties: { urca: { owner: a.name } } });
  /** Abre pelo nome, confere um aluguel e volta para onde estava. */
  const peek = async (player: Player, title: string, rent: RegExp): Promise<void> => {
    await player.page.getByRole('button', { name: title, exact: true }).tap();
    const deed = player.page.getByRole('dialog', { name: title });
    await expect(deed.getByText(rent)).toBeVisible();
    // Só consulta: nada se decide dali.
    await expect(deed.getByRole('button', { name: /Negociar|Hipotecar|Construir/ })).toHaveCount(0);
    await deed.getByRole('button', { name: 'Fechar' }).tap();
    await expect(deed).toHaveCount(0);
  };
  await a.roll(1, 2);
  await peek(a, 'Umarizal', /Com hotel/);
  await a.button('Mandar a leilão').tap();
  await expect(b.page.getByRole('heading', { name: 'Leilão: Umarizal' })).toBeVisible();
  await peek(b, 'Umarizal', /Com hotel/);
  for (const { page } of seats) await page.getByRole('button', { name: 'Sair do leilão' }).tap();

  await b.page.getByRole('button', { name: 'Negociar' }).tap();
  const builder = b.page.getByRole('dialog', { name: 'Negociar' });
  await builder.getByRole('button', { name: 'Somar CR$ 100.000' }).first().tap();
  await builder.getByRole('group', { name: 'Lado da proposta' }).getByRole('button').last().tap();
  await builder.getByRole('checkbox', { name: /Urca/ }).check();
  await builder.getByRole('button', { name: 'Enviar proposta' }).tap();
  await a.page.getByRole('button', { name: 'Ver proposta recebida' }).tap();
  await peek(a, 'Urca', /Com hotel/);
  // A proposta continua aberta, à espera da resposta.
  await expect(a.page.getByRole('dialog', { name: 'Propostas' }).getByRole('button', { name: 'Aceitar' })).toBeVisible();

  // Quem enviou acha a proposta no mesmo botão por onde a fez.
  await b.page.getByRole('button', { name: 'Negociar 1 em aberto' }).tap();
  const sent = builder.getByRole('list', { name: 'Propostas enviadas' });
  await expect(sent).toContainText(`Aguardando ${a.name}`);
  await sent.getByRole('button', { name: 'Cancelar' }).tap();
  await expect(sent).toHaveCount(0);
  await expect(a.page.getByRole('dialog', { name: 'Propostas' })).toHaveCount(0);
});

test('quem sai da detenção perde o selo na hora, e o aviso nunca fica meio coberto', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55]);
  const [a, b] = seatsOf(table);
  await table.arrange({
    players: { [a.name]: { position: 10, jailed: true } },
    properties: { urca: { owner: a.name }, saci: { owner: b.name } },
    nextCard: 'co-boleto',
  });
  const mark = (player: Player) => player.page.locator(`[data-jogador="${a.name}"]`).getByText('Na detenção');
  for (const player of [a, b]) await expect(mark(player)).toHaveCount(1);

  // Uma proposta e uma carta juntas fazem o painel crescer até por cima do aviso.
  await b.page.getByRole('button', { name: 'Negociar' }).tap();
  const builder = b.page.getByRole('dialog', { name: 'Negociar' });
  await builder.getByRole('checkbox', { name: /Saci/ }).check();
  await builder.getByRole('group', { name: 'Lado da proposta' }).getByRole('button').last().tap();
  await builder.getByRole('checkbox', { name: /Urca/ }).check();
  await builder.getByRole('button', { name: 'Enviar proposta' }).tap();
  await expect(a.button('Ver proposta recebida')).toBeVisible();
  await nextDice(1, 1);
  await tap(a, 'Tentar uma dupla');
  await expect(a.page.getByRole('heading', { name: 'Boleto vencido' })).toBeVisible();
  // A carta ainda está na tela, e a detenção já ficou para trás.
  for (const player of [a, b]) await expect(mark(player)).toHaveCount(0);
  await a.page.waitForTimeout(500);
  const overlap = await a.page.evaluate(() => {
    const card = document.querySelector('[data-acontecimento]');
    if (!card || getComputedStyle(card).visibility === 'hidden') return 0;
    return card.getBoundingClientRect().bottom - document.querySelector('[data-decisao] > div')!.getBoundingClientRect().top;
  });
  expect(overlap).toBeLessThanOrEqual(1);
});

test('carta, detenção e dívida cabem no painel do celular', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55_DEITADO, A55]);
  const [a] = seatsOf(table);
  await table.arrange({
    players: { [a.name]: { position: 10, jailed: true, cash: 60_000 } },
    properties: { pampulha: { owner: a.name }, savassi: { owner: a.name }, iara: { owner: a.name }, boto: { owner: a.name } },
    nextCard: 'co-boleto',
  });
  for (const name of ['Tentar uma dupla', 'Pagar CR$ 50.000']) await expect(a.button(name)).toBeInViewport({ ratio: 1 });
  await tap(a, 'Pagar CR$ 50.000');
  await a.expectCash(a.name, '10.000');
  // Da detenção, 2 passos: Contratempo, com a carta que cobra mais do que há em caixa.
  await nextDice(1, 1);
  await tap(a, 'Lançar dados');
  await expect(a.page.getByRole('heading', { name: 'Boleto vencido' })).toBeVisible();
  await tap(a, 'Entendi');
  await expect(a.page.getByText('Você deve')).toBeVisible();
  await expect(a.button('Resolver por mim')).toBeInViewport({ ratio: 1 });
  const option = a.page.getByRole('button', { name: /Hipotecar Pampulha/ });
  await option.tap();
  await a.page.waitForTimeout(400);
  await tap(a, 'Confirmar?');
  await tap(a, 'Pagar dívida');
  await a.expectCash(a.name, '80.000');
});

test('dar lance com o teclado aberto, em pé e deitado', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55], (host) => host.chooseRule('Com leilão'));
  const [a, b] = seatsOf(table);
  await nextDice(3, 4);
  await tap(a, 'Lançar dados');
  await tap(a, 'Mandar a leilão');
  // O teclado do Android encolhe a página: 348 px de altura no aparelho medido.
  await b.page.setViewportSize({ width: 384, height: 348 });
  await b.page.getByLabel('Outro valor, em mil').tap();
  await b.page.keyboard.type('75');
  await expect(b.button('Dar lance')).toBeInViewport({ ratio: 1 });
  await tap(b, 'Dar lance');
  await b.page.setViewportSize({ width: 832, height: 300 });
  await expect(a.page.getByText(`Maior lance: ${b.name}`)).toBeVisible();
  for (const name of ['85 mil', 'Sair do leilão']) await expect(a.button(name)).toBeInViewport({ ratio: 1 });
  await tap(a, 'Sair do leilão');
  for (const player of [a, b]) await player.expectCash(b.name, '1.425.000');
});

test('com uma janela aberta, avisa que a mesa está esperando', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55], (host) => host.chooseRule('Com leilão'));
  const [a, b] = seatsOf(table);
  await table.arrange({ properties: { barra: { owner: b.name } } });
  // Montando uma negociação, a pessoa não vê o leilão abrir, e ele tem relógio.
  await tap(b, 'Negociar');
  await nextDice(3, 4);
  await tap(a, 'Lançar dados');
  await tap(a, 'Mandar a leilão');
  await expect(b.page.getByRole('status').getByText('Leilão aberto: Rio Vermelho')).toBeVisible();
  await tap(b, 'Fechar');
  await expect(b.button('Sair do leilão')).toBeInViewport({ ratio: 1 });
  await tap(b, 'Sair do leilão');
  await tap(a, 'Sair do leilão');

  await b.space('barra').tap();
  await tap(a, 'Encerrar turno');
  await expect(b.page.getByRole('status').getByText('Chegou a sua vez.')).toBeVisible();
});

test('o "voltar" do celular fecha a janela, depois pergunta, e nunca tira da partida sozinho', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55]);
  const [a] = seatsOf(table);
  await a.page.getByRole('region', { name: 'Tabuleiro' }).tap({ position: { x: 190, y: 8 } });
  await tap(a, 'Fechar');
  await a.page.goBack();
  const question = a.page.getByRole('dialog', { name: 'Sair da mesa?' });
  await expect(question).toBeVisible();
  await tap(a, 'Continuar jogando');
  await a.page.goBack();
  await expect(question).toBeVisible();
  await tap(a, 'Ir para o início');
  await expect(a.button('Criar partida')).toBeVisible();
  // O lugar continua guardado.
  await a.page.goto(`/#/sala/${table.code}`);
  await expect(a.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
});

test('pinça amplia e reduz o tabuleiro, e o percurso acompanha a volta pelo Início', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55]);
  const [a] = seatsOf(table);
  const client = await a.page.context().newCDPSession(a.page);
  const pinch = async (from: number, to: number): Promise<void> => {
    const points = (gap: number) => [
      { x: 192 - gap, y: 240, id: 0 },
      { x: 192 + gap, y: 240, id: 1 },
    ];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
    for (let i = 1; i <= 6; i++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from + ((to - from) * i) / 6) });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await pinch(40, 130);
  await expect(a.button('Ver o tabuleiro inteiro')).toBeVisible();
  await pinch(130, 50);
  await expect(a.button('Ampliar o tabuleiro')).toBeVisible();

  /** Casas com a maior parte à vista no percurso, da esquerda para a direita. */
  const visible = () =>
    a.page.evaluate(() => {
      const strip = document.querySelector('.percurso')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.percurso-casa')]
        .filter((tile) => {
          const { left, width } = tile.getBoundingClientRect();
          return left + width * 0.5 > strip.left && left + width * 0.5 < strip.right;
        })
        .map((tile) => tile.querySelector('.percurso-nome')!.textContent);
    });
  await table.arrange({ players: { [a.name]: { position: 38 } } });
  await expect.poll(visible).toEqual(['Curupira Logística', 'Asa Sul', 'Malha Fina', 'Lago Sul', 'Início']);
  await nextDice(1, 2);
  await tap(a, 'Lançar dados');
  await a.expectPosition(a.name, 1);
  await expect.poll(visible).toEqual(['Lago Sul', 'Início', 'Cidade Velha', 'Oportunidade', 'Umarizal']);
});

test('quatro celulares, em pé e deitados, jogam rodadas inteiras e veem o mesmo', async ({ browser }) => {
  test.setTimeout(240_000);
  const table = await startTable(
    browser,
    ['Ana', 'Bia', 'Caio', 'Duda'],
    [A55, A55_DEITADO, devices['Pixel 7'], devices['Galaxy Tab S4']],
    (host) => host.chooseRule('Com leilão'),
  );
  const random = seeded(77);
  const robots = table.players.map((player) => new Robot(player, random, 0.4));
  for (let turn = 1; turn <= 14; ) {
    await Promise.all(robots.map((robot) => robot.step()));
    const { state } = await official(table.code);
    if (state.phase === 'GAME_OVER') break;
    turn = state.turn;
  }
  await expectAllAgree(table.code, table.players);
});
