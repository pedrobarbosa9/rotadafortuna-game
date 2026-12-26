import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { expectAllAgree, official } from './robot';
import { Player, nextDice, startTable, type Table } from './support';

/** Toca como um dedo. Falha se algo estiver cobrindo o botão. */
export const tap = (player: Player, name: string | RegExp): Promise<void> => player.button(name).tap();

/** Quem está na vez e a próxima pessoa. */
export const seatsOf = ({ seats }: Table): [Player, Player] => [seats[0]!, seats[1]!];

export async function expectFits(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => [
    document.documentElement.scrollWidth - window.innerWidth,
    document.documentElement.scrollHeight - window.innerHeight,
  ]);
  expect(overflow).toEqual([0, 0]);
}

/** Botões menores que o recomendado para o dedo. As casas do anel ficam de fora: o percurso as amplia. */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    return [...root.querySelectorAll<HTMLElement>('button, input')]
      .filter((element) => element.checkVisibility() && !element.closest('.tile, .percurso li[aria-hidden], label, [popover]'))
      .map((element) => ({ element, box: (element.closest('label') ?? element).getBoundingClientRect() }))
      .filter(({ element, box }) => !element.matches('.tile') && (box.height < 43.5 || box.width < 40))
      .map(({ element, box }) => `${element.getAttribute('aria-label') ?? element.textContent} (${Math.round(box.width)}x${Math.round(box.height)})`);
  });
}

/** Do convite à primeira cobrança de aluguel, com duas pessoas no mesmo tipo de aparelho e só com toques. */
export async function playFullFlow(browser: Browser, device: BrowserContextOptions): Promise<void> {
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
  await guest.page.goto(`/#/sala/${code}`);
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

  // Consultar sem sair da mesa: percurso de perto, escritura, histórico, menu.
  const near = first.page.locator('[data-percurso="umarizal"]');
  if (await near.isVisible()) await near.tap();
  else await first.space('umarizal').tap();
  await expect(first.page.getByRole('dialog', { name: 'Umarizal' })).toContainText('CR$ 90.000');
  await tap(first, 'Fechar');
  for (const [button, title] of [
    ['Histórico', 'Histórico'],
    ['Menu', 'Menu'],
    ['Títulos', 'Meus títulos'],
  ] as const) {
    await tap(first, button);
    await expect(first.page.getByRole('dialog', { name: title })).toBeVisible();
    expect(await smallTargets(first.page), title).toEqual([]);
    await tap(first, 'Fechar');
  }
  await expectAllAgree(table.code, players);
}

/** Dois toques com o intervalo de quem leu o "Confirmar?". Um toque duplo acidental não vale. */
async function confirmTap(button: Locator): Promise<void> {
  const page = button.page();
  await button.tap();
  const armed = page.getByRole('button', { name: 'Confirmar?' });
  await expect(armed).toBeVisible();
  await page.waitForTimeout(400);
  await armed.tap();
}

/**
 * A decisão está ao alcance do dedo: cada botão inteiro na tela sem rolar nada, com pelo menos 44 px
 * e sem outro elemento por cima, do centro às bordas. E a mesa continua sem rolagem.
 */
async function expectReachable(player: Player, ...names: string[]): Promise<void> {
  for (const name of names) {
    // Só no painel da decisão: a barra de baixo também tem um "Negociar".
    const button = player.page.getByRole('region', { name: 'Sua decisão' }).getByRole('button', { name, exact: true });
    await expect(button, name).toBeInViewport({ ratio: 1 });
    // O véu contra toque duplo cobre a decisão por um instante, de propósito: daí a repetição.
    await expect
      .poll(
        () =>
          button.evaluate((element) => {
            const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
            if (height < 43.5 || width < 43.5) return `pequeno: ${Math.round(width)}x${Math.round(height)}`;
            const [x, y] = [(left + right) / 2, (top + bottom) / 2];
            const points = [[x, y], [left + 6, y], [right - 6, y], [x, top + 4], [x, bottom - 4]] as const;
            const cover = points.map((point) => document.elementFromPoint(...point)).find((hit) => !element.contains(hit));
            return cover === undefined ? 'livre' : `coberto por ${cover?.outerHTML.slice(0, 80)}`;
          }),
        { message: name },
      )
      .toBe('livre');
  }
  expect(await smallTargets(player.page)).toEqual([]);
  await expectFits(player.page);
}

/** Vende um hotel pela aba Vender e depois o grupo inteiro, ainda com um hotel de pé. */
export async function sellBuildings(browser: Browser, device: BrowserContextOptions): Promise<void> {
  const table = await startTable(browser, ['Ana', 'Bia'], [device, device]);
  const [a, b] = seatsOf(table);
  await table.arrange({
    properties: { 'cidade-velha': { owner: a.name, level: 5 }, umarizal: { owner: a.name, level: 5 } },
  });
  await expectReachable(a, 'Lançar dados', 'Administrar');
  await tap(a, 'Administrar');
  await tap(a, 'Vender');
  const sheet = a.page.getByRole('dialog', { name: 'Meus títulos' });
  const row = sheet.getByRole('listitem').filter({ hasText: 'Cidade Velha' });
  expect(await smallTargets(a.page)).toEqual([]);
  await confirmTap(row.getByRole('button'));
  // Metade dos CR$ 50.000 do nível. O hotel volta a ser quatro casas.
  await a.expectCash(a.name, '1.525.000');
  // Por igual: a outra precisa descer antes de esta vender de novo, e a linha diz isso.
  await expect(row.getByRole('button')).toBeDisabled();
  await expect(row).toContainText('por igual');

  await tap(a, 'Todos');
  await sheet.getByRole('button', { name: /Umarizal/ }).tap();
  const sellAll = a.page.getByRole('dialog', { name: 'Umarizal' }).getByRole('button', { name: /Vender tudo do grupo/ });
  await expect(sellAll).toContainText('225.000');
  expect(await smallTargets(a.page)).toEqual([]);
  await confirmTap(sellAll);
  for (const player of [a, b]) await player.expectCash(a.name, '1.750.000');
  // Sem construções, a opção some.
  await expect(sellAll).toHaveCount(0);
  const { state } = await official(table.code);
  expect([state.properties['cidade-velha']!.level, state.properties['umarizal']!.level]).toEqual([0, 0]);
  expect([state.bank.houses, state.bank.hotels]).toEqual([48, 12]);
}

/** As três saídas da detenção, e uma tentativa que falha. */
export async function leaveJail(browser: Browser, device: BrowserContextOptions): Promise<void> {
  const table = await startTable(browser, ['Ana', 'Bia'], [device, device]);
  const [a, b] = seatsOf(table);
  const jailed = { [a.name]: { position: 10, jailed: true } };
  /** A outra pessoa anda três casas até a Praça Livre, onde nada acontece, e passa a vez. */
  const passOther = async (): Promise<void> => {
    await table.arrange({ players: { [b.name]: { position: 17 } } });
    await nextDice(1, 2);
    await tap(b, 'Lançar dados');
    await tap(b, 'Encerrar turno');
  };

  // Fiança: paga e lança os dados normalmente.
  await table.arrange({ players: jailed });
  await expectReachable(a, 'Tentar uma dupla', 'Pagar CR$ 50.000');
  await tap(a, 'Pagar CR$ 50.000');
  await a.expectCash(a.name, '1.450.000');
  await expectReachable(a, 'Lançar dados');

  // Dupla: sai andando, mas sem jogada extra.
  await table.arrange({ players: jailed });
  await nextDice(5, 5);
  await tap(a, 'Tentar uma dupla');
  await a.expectPosition(a.name, 20);
  await expectReachable(a, 'Encerrar turno');
  await tap(a, 'Encerrar turno');
  await passOther();

  // Carta: a pessoa ganha uma em Oportunidade e a usa quando for detida.
  await table.arrange({ players: { [a.name]: { position: 15 } }, nextCard: 'op-habeas-corpus' });
  await nextDice(1, 2);
  await tap(a, 'Lançar dados');
  await expectReachable(a, 'Entendi');
  await tap(a, 'Entendi');
  await tap(a, 'Encerrar turno');
  await passOther();
  await table.arrange({ players: jailed });
  await expectReachable(a, 'Tentar uma dupla', 'Pagar CR$ 50.000', 'Usar carta');

  // Antes de usar, uma tentativa que falha: continua detida, e o painel conta as chances.
  await nextDice(1, 2);
  await tap(a, 'Tentar uma dupla');
  await tap(a, 'Encerrar turno');
  await passOther();
  await expect(a.page.getByText('Tentativa 2 de 3')).toBeVisible();
  await tap(a, 'Usar carta');
  await expectReachable(a, 'Lançar dados');
  // Nem a dupla nem a carta custaram nada além da primeira fiança.
  for (const player of [a, b]) await player.expectCash(a.name, '1.450.000');
  const { state } = await official(table.code);
  expect(Object.values(state.players).find(({ name }) => name === a.name)).toMatchObject({ jailed: false, heldCards: [] });
}

/** Levanta dinheiro até conseguir pagar, vendendo hotéis sem casas no banco para trocá-los. Depois, uma dívida sem saída. */
export async function settleDebt(browser: Browser, device: BrowserContextOptions): Promise<void> {
  const table = await startTable(browser, ['Ana', 'Bia'], [device, device]);
  const [a, b] = seatsOf(table);
  // As 48 casas estão em uso: o hotel não pode voltar a ser quatro casas, e só resta vender o grupo.
  const others = ['pelourinho', 'rio-vermelho', 'barra', 'recife-antigo', 'alto-da-se', 'boa-viagem', 'praia-de-iracema', 'ponta-negra', 'meireles', 'santa-tereza', 'pampulha'];
  await table.arrange({
    players: { [a.name]: { position: 36, cash: 5_000 } },
    properties: {
      ...Object.fromEntries(others.map((id) => [id, { owner: b.name, level: 4 }])),
      savassi: { owner: b.name, level: 3 },
      'asa-sul': { owner: b.name },
      'lago-sul': { owner: b.name, level: 1 },
      'cidade-velha': { owner: a.name, level: 5 },
      umarizal: { owner: a.name, level: 5 },
    },
  });
  await nextDice(1, 2);
  await tap(a, 'Lançar dados');
  await expect(a.page.getByText('Você deve CR$ 260.000')).toBeVisible();
  await expect(a.page.getByText('Faltam CR$ 255.000.')).toBeVisible();
  await expect(a.button('Pagar dívida')).toHaveCount(0);
  await expect(a.button('Declarar falência')).toHaveCount(0);
  await expectReachable(a, 'Resolver por mim', 'Negociar');
  await tap(a, 'Resolver por mim');
  const plan = a.page.getByRole('dialog', { name: 'Resolver por mim?' });
  await expect(plan).toContainText('O jogo vende tudo de Belém e hipoteca 1 título. Hipotecas: Cidade Velha. A dívida fica paga, e sobram CR$ 30.000.');
  await expectReachable(a, 'Resolver e pagar', 'Quero escolher');
  await tap(a, 'Quero escolher');

  const option = (name: RegExp): Locator => a.page.getByRole('button', { name });
  await confirmTap(option(/Vender tudo em Belém/));
  await a.expectCash(a.name, '255.000');
  // Ainda faltam CR$ 5.000: com o grupo vazio, agora dá para hipotecar.
  await expect(a.button('Pagar dívida')).toHaveCount(0);
  await confirmTap(option(/Hipotecar Cidade Velha/));
  await a.expectCash(a.name, '290.000');
  await expectReachable(a, 'Pagar dívida', 'Negociar');
  await tap(a, 'Pagar dívida');
  for (const player of [a, b]) await player.expectCash(a.name, '30.000');
  await tap(a, 'Encerrar turno');

  // Mesma casa, sem ter de onde tirar: a falência aparece, pede confirmação e encerra a partida de dois.
  await table.arrange({ players: { [a.name]: { position: 36, cash: 10_000 }, [b.name]: { position: 17 } } });
  await nextDice(1, 2);
  await tap(b, 'Lançar dados');
  await tap(b, 'Encerrar turno');
  await nextDice(1, 2);
  await tap(a, 'Lançar dados');
  await expect(a.page.getByText(/Mesmo vendendo tudo, faltariam/)).toBeVisible();
  await expectReachable(a, 'Pagar dívida', 'Negociar', 'Declarar falência');
  await tap(a, 'Declarar falência');
  const question = a.page.getByRole('dialog', { name: 'Declarar falência?' });
  expect(await smallTargets(a.page)).toEqual([]);
  await question.getByRole('button', { name: 'Continuar tentando' }).tap();
  await expect(question).toHaveCount(0);
  await tap(a, 'Declarar falência');
  await question.getByRole('button', { name: 'Declarar falência' }).tap();
  await expect(a.page.getByRole('heading', { name: `${b.name} venceu!` })).toBeVisible();
  await expect(b.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
}
