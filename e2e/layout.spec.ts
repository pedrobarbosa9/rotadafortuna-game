import { expect, test, type Page } from '@playwright/test';
import { closeAll, nextDice, openLobby, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const SCREENS = [
  { name: 'celular pequeno', width: 360, height: 560 },
  // O mesmo A55 com a letra do sistema em 130%: o Chrome do Android a aplica como ampliação, e a página fica mais estreita.
  { name: 'celular com letra grande', width: 295, height: 517 },
  // Galaxy A55 no Chrome, descontada a barra do navegador: medido no aparelho.
  { name: 'celular', width: 384, height: 673 },
  { name: 'celular deitado', width: 832, height: 300 },
  { name: 'janela baixa', width: 960, height: 600 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'notebook', width: 1280, height: 640 },
  { name: 'monitor', width: 1920, height: 1080 },
];
// O pior caso: seis pessoas com apelidos do tamanho máximo.
const NAMES = ['Maximiliana Wong', 'Wanderley Magno', 'Guilhermina Wolf', 'Washington Melo', 'Emmanuelle Gomm', 'Bartholomeu Wagn'];

/** Defeitos de layout que dá para medir: texto cortado, botão coberto ou fora da tela, rolagem lateral. */
async function defects(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const label = (element: Element): string =>
      `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 50)}"`;
    if (document.documentElement.scrollWidth > window.innerWidth + 1) found.push('a página rola para o lado');
    const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    // Os dois ficam um sobre o outro no meio da mesa, e o cartão muda de altura com os apelidos.
    const [card, dice] = ['[data-acontecimento]', '[data-dados]'].map((selector) => document.querySelector(selector));
    if (card?.checkVisibility() && dice?.checkVisibility()) {
      const covered = dice.getBoundingClientRect().bottom - card.getBoundingClientRect().top;
      if (covered > 4) found.push(`o cartão do último acontecimento cobre ${Math.round(covered)}px dos dados`);
    }

    for (const element of root.querySelectorAll<HTMLElement>('button, .dinheiro, h1, h2, h3, p, dd, dt, label, .placa')) {
      if (!element.checkVisibility() || element.closest('.sr-only, .tile, .percurso, nav, [aria-hidden="true"], [inert]')) continue;
      const style = getComputedStyle(element);
      // Saldo e preço nunca podem terminar em reticências.
      if (element.matches('.dinheiro') && style.textOverflow === 'ellipsis' && element.scrollWidth > element.clientWidth) {
        found.push(`valor abreviado: ${label(element)}`);
      }
      // Nem passar da própria caixa: sobre outra coisa, o último dígito some do mesmo jeito.
      if (element.matches('.dinheiro') && element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1) {
        found.push(`valor não cabe: ${label(element)}`);
      }
      const clips = style.overflowX !== 'visible' || style.overflowY !== 'visible';
      if (clips && style.textOverflow !== 'ellipsis' && element.scrollWidth > element.clientWidth + 1) {
        found.push(`texto cortado: ${label(element)}`);
      }
      // Passa da borda do painel que o contém, mesmo sem ser cortado.
      const box = element.getBoundingClientRect();
      const container = element.parentElement!.closest('section, article, dialog, aside, li, main') ?? document.body;
      const panel = container.getBoundingClientRect();
      const scrolls = element.closest('.rolagem, .percurso, .overflow-x-auto') !== null;
      if (!scrolls && box.width > 0 && (box.right > panel.right + 2 || box.left < panel.left - 2)) {
        found.push(`vaza do painel: ${label(element)}`);
      }
    }
    // O saldo de cada pessoa fica à vista sem rolar nada, por maior que seja a mesa.
    for (const amount of root.querySelectorAll('[data-saldo]')) {
      const area = amount.closest('.rolagem')?.getBoundingClientRect();
      const box = amount.getBoundingClientRect();
      if (area && (box.top < area.top - 1 || box.bottom > area.bottom + 1)) found.push(`saldo fora da vista: ${label(amount)}`);
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')) {
      // Em `inert` ninguém toca: é a lista invisível que segura a altura da janela de títulos.
      if (!button.checkVisibility() || button.closest('.sr-only, .percurso, nav, [inert]')) continue;
      button.scrollIntoView({ block: 'center', inline: 'center' });
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      // Painéis de decisão altos cobrem o tabuleiro de propósito, em vez de empurrá-lo: as casas e a ajuda dele. Com a
      // tela em pé, os saldos dos jogadores nunca podem ser cobertos.
      const decision = document.querySelector('[aria-label="Sua decisão"]');
      const isUnderDecision = decision?.contains(hit) && !decision.contains(button);
      if (isUnderDecision && (button.matches('.tile, [data-ajuda="tabuleiro"]') || window.innerWidth > window.innerHeight)) continue;
      if (!hit || !(button.contains(hit) || hit.closest('button') === button)) {
        found.push(`botão coberto por ${hit ? label(hit) : 'nada'}: ${label(button)}`);
      }
    }
    window.scrollTo(0, 0);
    return [...new Set(found)];
  });
}

/** Avisos passageiros cobrem a faixa do topo no celular por alguns segundos, e podem ser dispensados. */
async function dismissNotices(page: Page): Promise<void> {
  for (const notice of await page.getByRole('button', { name: 'Dispensar aviso' }).all()) {
    await notice.click({ timeout: 500 }).catch(() => undefined);
  }
  await expect(page.getByRole('button', { name: 'Dispensar aviso' })).toHaveCount(0, { timeout: 8_000 });
}

/** Passa da proteção contra toque duplo, que cobre o painel por um instante. Com o computador ocupado, ela demora mais. */
async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(450);
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll('.guarda-toque')].flatMap((veil) => veil.getAnimations()).map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}

async function sweep(page: Page, what: string): Promise<string[]> {
  const problems: string[] = [];
  await dismissNotices(page);
  for (const { name, width, height } of SCREENS) {
    await page.setViewportSize({ width, height });
    await settle(page);
    problems.push(...(await defects(page)).map((defect) => `${what}, ${name}: ${defect}`));
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${what}-${width}.png` });
  }
  return problems;
}

test('nenhuma tela corta texto, cobre botão ou rola para o lado, do celular ao monitor', async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/');
  problems.push(...(await sweep(visitor, 'início')));
  await visitor.getByRole('button', { name: 'Ver as regras' }).click();
  problems.push(...(await sweep(visitor, 'regras')));
  await visitor.keyboard.press('Escape');

  const lobby = await openLobby(browser, NAMES.slice(0, 5));
  problems.push(...(await sweep(lobby.players[0]!.page, 'lobby do anfitrião')));
  problems.push(...(await sweep(lobby.players[1]!.page, 'lobby')));
  await lobby.players[1]!.button('QR Code').click();
  problems.push(...(await sweep(lobby.players[1]!.page, 'QR Code')));
  await visitor.goto(`/#/sala/${lobby.code}`);
  await expect(visitor.getByText(/Mesa de/)).toBeVisible();
  problems.push(...(await sweep(visitor, 'convite')));
  await closeAll(browser);

  const table = await startTable(browser, NAMES);
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  const { page } = first;
  await table.arrange({
    players: { [first.name]: { cash: 12_345_500, position: 0 }, [second.name]: { cash: 9_876_500 } },
    properties: {
      'cidade-velha': { owner: first.name, level: 4 },
      umarizal: { owner: first.name, level: 5 },
      'moinhos-de-vento': { owner: first.name, mortgaged: true },
      'praia-de-iracema': { owner: first.name },
      uirapuru: { owner: first.name, mortgaged: true },
      boitata: { owner: first.name },
      curupira: { owner: first.name },
      'largo-da-ordem': { owner: second.name, mortgaged: true },
      iara: { owner: second.name },
    },
  });
  problems.push(...(await sweep(page, 'mesa')));
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: /Umarizal, Belém/ }).click();
  problems.push(...(await sweep(page, 'título próprio')));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Negociar' }).first().click();
  problems.push(...(await sweep(page, 'negociação')));
  await page.setViewportSize({ width: 1440, height: 900 });
  const dialog = page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByRole('button', { name: second.name }).click();
  await dialog.getByRole('checkbox', { name: /Praia de Iracema/ }).check();
  await dialog.getByRole('checkbox', { name: /Moinhos de Vento/ }).check();
  await dialog.getByRole('spinbutton').last().fill('4500');
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click();
  await expect(second.page.getByText(/quer negociar/)).toBeVisible();
  problems.push(...(await sweep(second.page, 'proposta recebida')));

  await page.locator(`[data-jogador="${first.name}"]`).click();
  problems.push(...(await sweep(page, 'patrimônio')));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Escape');

  await nextDice(3, 4);
  await first.button('Lançar dados').click();
  await expect(first.button('Comprar')).toBeEnabled();
  problems.push(...(await sweep(page, 'compra')));

  // Dívida impagável, com todas as opções de levantar dinheiro na lista.
  await page.setViewportSize({ width: 1440, height: 900 });
  await first.button('Recusar').click();
  await first.endTurn();
  await table.arrange({
    players: { [second.name]: { cash: 1_500, position: 0 } },
    properties: { 'asa-sul': { owner: first.name, level: 5 }, 'lago-sul': { owner: first.name, level: 5 }, pelourinho: { owner: first.name } },
    nextCard: 'co-boleto',
  });
  await nextDice(6, 6);
  await second.button('Lançar dados').click();
  await second.button('Entendi').click();
  await expect(second.page.getByText('Você deve')).toBeVisible();
  problems.push(...(await sweep(second.page, 'dívida')));
  problems.push(...(await sweep(page, 'esperando o devedor')));

  expect(problems).toEqual([]);
});

test('com relógio e meta, o prazo da decisão e o patrimônio cabem em qualquer tela', async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const table = await startTable(browser, NAMES, [], async (host) => {
    await host.page.getByText('30 min', { exact: true }).click();
    await host.chooseRule('4,5 milhões');
  });
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  // O aviso só existe nos últimos 30 segundos, e cada varredura leva alguns.
  await table.arrange({ turnMs: 32_000 });
  await expect(first.page.getByRole('timer')).toBeVisible({ timeout: 10_000 });
  const [mine, theirs] = await Promise.all([sweep(first.page, 'prazo próprio'), sweep(second.page, 'prazo de outro')]);
  problems.push(...mine, ...theirs);
  await expect(second.page.getByRole('timer')).toBeVisible();
  // No computador o patrimônio está sempre à vista, e já foi conferido. No celular fica no menu.
  for (const { name, width, height } of SCREENS.slice(0, 4)) {
    await second.page.setViewportSize({ width, height });
    const menu = second.page.getByRole('dialog', { name: 'Menu' });
    if (!(await menu.isVisible())) await second.button('Menu').click();
    await expect(menu.getByText('Seu patrimônio')).toBeVisible();
    await settle(second.page);
    problems.push(...(await defects(second.page)).map((defect) => `menu com relógio, ${name}: ${defect}`));
  }
  expect(problems).toEqual([]);
});

test('as janelas de consulta cabem em qualquer tela', async ({ browser }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  // Quem já jogou muito, para a janela das partidas ter o que mostrar.
  const played = (index: number) => ({ gameId: `g${index}`, playerId: 'a', endedAt: 1_766_700_000_000, place: index + 1, players: 6, worth: 12_345_000, gained: [] });
  const visitor = await (await browser.newContext()).newPage();
  await visitor.addInitScript(
    (record) => localStorage.setItem('rota-da-fortuna:partidas', record),
    JSON.stringify({ games: 125, wins: 60, bestWorth: 123_456_000, achievements: ['primeira-vitoria', 'atlas'], recent: [0, 1, 2, 3, 4, 5].map(played) }),
  );
  await visitor.goto('/');
  for (const name of ['Minhas partidas', 'Preferências']) {
    await visitor.setViewportSize({ width: 1440, height: 900 });
    await visitor.getByRole('button', { name }).click();
    problems.push(...(await sweep(visitor, name)));
    await visitor.keyboard.press('Escape');
  }

  const table = await startTable(browser, NAMES, [], async (host) => {
    await host.chooseRule('Com festa');
  });
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  const { page } = first;
  await table.arrange({
    festival: 'largo-da-ordem',
    players: { [first.name]: { cash: 12_345_500, position: 3 } },
    properties: {
      'cidade-velha': { owner: first.name, level: 1 },
      umarizal: { owner: first.name },
      'largo-da-ordem': { owner: first.name },
      'moinhos-de-vento': { owner: first.name, mortgaged: true },
      'praia-de-iracema': { owner: first.name },
      uirapuru: { owner: first.name, mortgaged: true },
      boitata: { owner: first.name },
    },
  });
  const open = async (what: string, show: () => Promise<void>): Promise<void> => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await show();
    problems.push(...(await sweep(page, what)));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await first.roll(3, 4);
  const task = (name: string) => async (): Promise<void> => {
    await first.button('Construir').click();
    await page.getByRole('dialog', { name: 'Meus títulos' }).getByRole('button', { name, exact: true }).click();
  };
  for (const name of ['Todos', 'Construir', 'Vender', 'Hipotecar', 'Resgatar']) await open(`gestão, ${name}`, task(name));
  await open('título em festa', () => page.locator('[data-casa="largo-da-ordem"]').click());
  await open('empresa', () => page.locator('[data-casa="boitata"]').click());
  await open('menu', () => first.button('Menu').click());
  await open('preferências na mesa', () => first.fromMenu('Preferências'));

  // As que só existem no celular.
  for (const { name, width, height } of SCREENS.slice(0, 4)) {
    await page.setViewportSize({ width, height });
    for (const window of ['Histórico', 'Reagir']) {
      await page.getByRole('navigation', { name: 'Consultas' }).getByRole('button', { name: window, exact: true }).click();
      await settle(page);
      problems.push(...(await defects(page)).map((defect) => `${window}, ${name}: ${defect}`));
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }

  // A dívida que o jogo pode resolver, com muita coisa para vender.
  await page.setViewportSize({ width: 1440, height: 900 });
  await first.endTurn();
  await table.arrange({
    festival: 'asa-sul',
    players: { [second.name]: { cash: 1_500, position: 0 } },
    properties: {
      'asa-sul': { owner: first.name, level: 5 },
      'lago-sul': { owner: first.name, level: 5 },
      pelourinho: { owner: second.name, level: 4 },
      barra: { owner: second.name, level: 4 },
      'rio-vermelho': { owner: second.name, level: 4 },
      saci: { owner: second.name },
      iara: { owner: second.name },
    },
    nextCard: 'co-enchente',
  });
  await nextDice(6, 6);
  await second.button('Lançar dados').click();
  await second.button('Entendi').click();
  // Estas moram dentro do painel, que é outro no celular: abrem de novo em cada tamanho.
  for (const { name, width, height } of SCREENS) {
    await second.page.setViewportSize({ width, height });
    for (const [button, title] of [['Resolver por mim', 'Resolver por mim?'], ['Ajuda: Como pagar uma dívida', 'Como pagar uma dívida']] as const) {
      await settle(second.page);
      await second.button(button).click();
      await expect(second.page.getByRole('dialog', { name: title })).toBeVisible();
      problems.push(...(await defects(second.page)).map((defect) => `${title}, ${name}: ${defect}`));
      await second.page.keyboard.press('Escape');
    }
    problems.push(...(await defects(second.page)).map((defect) => `dívida que dá para pagar, ${name}: ${defect}`));
  }

  expect(problems).toEqual([]);
});

test('detenção, leilão e vitória cabem em qualquer tela', async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const table = await startTable(browser, NAMES.slice(0, 2), [], (host) =>
    host.chooseRule('Com leilão'),
  );
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({ players: { [first.name]: { cash: 20_000, position: 10, jailed: true } } });
  await expect(first.page.getByText('Você está na detenção')).toBeVisible();
  problems.push(...(await sweep(first.page, 'detenção')));

  // Os dois ricos: com o lance fora do alcance do outro, o leilão acabaria na hora.
  const rich = { cash: 12_345_000 };
  await table.arrange({ players: { [first.name]: { ...rich, position: 0, jailed: false }, [second.name]: rich } });
  await first.page.setViewportSize({ width: 1440, height: 900 });
  await nextDice(3, 4);
  await first.button('Lançar dados').click();
  await first.button('Mandar a leilão').click();
  await first.page.getByRole('spinbutton').fill('11000');
  await first.button('Dar lance').click();
  await expect(second.page.getByText(/Maior lance/)).toBeVisible();
  await dismissNotices(second.page);
  // O leilão acaba sozinho em segundos: só os celulares menores e o deitado.
  for (const { width, height } of [SCREENS[0]!, SCREENS[1]!, SCREENS[3]!]) {
    await second.page.setViewportSize({ width, height });
    await settle(second.page);
    problems.push(...(await defects(second.page)).map((defect) => `leilão, ${width}: ${defect}`));
  }

  await second.page.setViewportSize({ width: 1440, height: 900 });
  await second.abandon();
  await expect(first.page.getByText('Você venceu!')).toBeVisible({ timeout: 15_000 });
  problems.push(...(await sweep(first.page, 'vitória')));
  expect(problems).toEqual([]);
});

test('a decisão de compra fica inteira à vista em qualquer janela de computador, mesmo com a dica', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first] = seats;
  await first!.roll(1, 2);
  for (const [width, height] of [[1100, 700], [1200, 640], [1280, 720], [1366, 657], [1366, 768], [1920, 1080]] as const) {
    await first!.page.setViewportSize({ width, height });
    await settle(first!.page);
    for (const name of ['Comprar', 'Recusar']) await expect(first!.button(name), `${name} em ${width} x ${height}`).toBeInViewport({ ratio: 1 });
    const hint = first!.page.locator('[data-dica="compra"]');
    if (await hint.isVisible()) await expect(hint, `dica em ${width} x ${height}`).toBeInViewport({ ratio: 1 });
  }
});
