import { devices, expect, test, type BrowserContextOptions, type Page } from '@playwright/test';
import { Robot, expectAllAgree, official, seeded } from './robot';
import { Player, closeAll, nextDice, startTable, type Table } from './support';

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

/** Toca como um dedo. Falha se algo estiver cobrindo o botão. */
const tap = (player: Player, name: string | RegExp): Promise<void> => player.button(name).tap();

/** Quem está na vez e a próxima pessoa. */
const seatsOf = ({ seats }: Table): [Player, Player] => [seats[0]!, seats[1]!];

async function expectFits(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => [
    document.documentElement.scrollWidth - window.innerWidth,
    document.documentElement.scrollHeight - window.innerHeight,
  ]);
  expect(overflow).toEqual([0, 0]);
}

/** Botões menores que o recomendado para o dedo. As casas do anel ficam de fora: o percurso as amplia. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    return [...root.querySelectorAll<HTMLElement>('button, input')]
      .filter((element) => element.checkVisibility() && !element.closest('.tile, .percurso li[aria-hidden], label, [popover]'))
      .map((element) => ({ element, box: (element.closest('label') ?? element).getBoundingClientRect() }))
      .filter(({ element, box }) => !element.matches('.tile') && (box.height < 43.5 || box.width < 40))
      .map(({ element, box }) => `${element.getAttribute('aria-label') ?? element.textContent} (${Math.round(box.width)}x${Math.round(box.height)})`);
  });
}

for (const [name, device] of SCREENS) {
  test(`fluxo completo só com toques: ${name}`, async ({ browser }) => {
    test.setTimeout(150_000);
    // Anfitrião pelo celular: cria, configura e convida.
    const host = new Player('Ana', await (await browser.newContext({ ...device, locale: 'pt-BR' })).newPage());
    await host.page.goto('/');
    await host.page.getByLabel('Seu apelido').tap();
    await host.page.keyboard.type('Ana');
    expect(await smallTargets(host.page)).toEqual([]);
    await tap(host, 'Criar partida');
    const code = (await host.page.locator('[data-codigo]').getAttribute('data-codigo'))!;

    // A outra pessoa entra pelo link do convite, também no celular.
    const guest = new Player('Bia', await (await browser.newContext({ ...device, locale: 'pt-BR' })).newPage());
    await guest.page.goto(`/sala/${code}`);
    await guest.page.getByLabel('Seu apelido').tap();
    await guest.page.keyboard.type('Bia');
    await tap(guest, 'Entrar em partida');

    await guest.button('Tucano').tap();
    await expect(guest.button('Tucano')).toHaveAttribute('aria-pressed', 'true');
    await tap(guest, 'Estou pronto');
    expect(await smallTargets(guest.page)).toEqual([]);
    // Iniciar está sempre à vista, sem rolar a página até ele.
    await expect(host.button('Iniciar partida')).toBeInViewport({ ratio: 1 });
    await tap(host, 'Iniciar partida');
    for (const { page } of [host, guest]) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();

    const { state } = await official(code);
    const players = [host, guest];
    const seats = state.order.map((id) => players.find((player) => player.name === state.players[id]!.name)!);
    const [first, second] = [seats[0]!, seats[1]!];
    const table = { code, players, seats } as Table;

    // Comprar.
    await expectFits(first.page);
    await nextDice(1, 2);
    await tap(first, 'Lançar dados');
    for (const button of ['Comprar', 'Recusar']) await expect(first.button(button)).toBeInViewport({ ratio: 1 });
    expect(await smallTargets(first.page)).toEqual([]);
    await tap(first, 'Comprar');
    await tap(first, 'Encerrar turno');

    // Pagar aluguel: cai na mesma casa.
    await nextDice(1, 2);
    await tap(second, 'Lançar dados');
    await expect(second.button('Encerrar turno')).toBeVisible();
    for (const player of players) {
      await player.expectCash(first.name, '1.417.000');
      await player.expectCash(second.name, '1.493.000');
    }
    await expectFits(second.page);
    await tap(second, 'Encerrar turno');

    // Consultar sem sair da mesa: percurso de perto, escritura, histórico, sala.
    const near = first.page.locator('[data-percurso="umarizal"]');
    if (await near.isVisible()) await near.tap();
    else await first.space('umarizal').tap();
    await expect(first.page.getByRole('dialog', { name: 'Umarizal' })).toContainText('CR$ 90.000');
    await tap(first, 'Fechar');
    for (const [button, title] of [
      ['Histórico', 'Histórico'],
      ['Sala', 'Sala'],
      ['Títulos', 'Meus títulos'],
    ] as const) {
      await tap(first, button);
      await expect(first.page.getByRole('dialog', { name: title })).toBeVisible();
      expect(await smallTargets(first.page), title).toEqual([]);
      await tap(first, 'Fechar');
    }
    await expectAllAgree(table.code, players);
  });
}

test('construir, vender, hipotecar e resgatar pelo celular', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55]);
  const [a] = seatsOf(table);
  await table.arrange({
    properties: { 'cidade-velha': { owner: a.name }, umarizal: { owner: a.name }, saci: { owner: a.name } },
  });
  const sheet = a.page.getByRole('dialog', { name: 'Meus títulos' });
  const row = (title: string) => sheet.getByRole('listitem').filter({ hasText: title });

  await tap(a, 'Administrar');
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
  await tap(b, 'Aceitar');
  // Respondida a última, a janela se fecha sozinha.
  await expect(b.page.getByRole('dialog')).toHaveCount(0);
  for (const player of [a, b]) await player.expectCash(a.name, '1.650.000');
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
  await expect(a.page.getByText('Boleto vencido')).toBeVisible();
  await tap(a, 'Entendi');
  await expect(a.page.getByText('Você deve')).toBeVisible();
  await expect(a.button('Pagar dívida')).toBeInViewport({ ratio: 1 });
  const option = a.page.getByRole('button', { name: /Hipotecar Pampulha/ });
  await option.tap();
  await a.page.waitForTimeout(400);
  await tap(a, 'Confirmar?');
  await tap(a, 'Pagar dívida');
  await a.expectCash(a.name, '80.000');
});

test('dar lance com o teclado aberto, em pé e deitado', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55], (host) => host.button('Com leilão').tap());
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
  const table = await startTable(browser, ['Ana', 'Bia'], [A55, A55], (host) => host.button('Com leilão').tap());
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
  await expect(b.page.getByText('Chegou a sua vez.')).toBeVisible();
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
  await a.page.goto(`/sala/${table.code}`);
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
    (host) => host.button('Com leilão').tap(),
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
