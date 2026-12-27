import { devices, expect, test, type Page } from '@playwright/test';
import { BRAND } from '@rota/shared';
import { official } from './robot';
import { closeAll, startTable, type Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

/** Uma volta no tabuleiro em cinco paradas sem decisão, com as faces que levam de uma à outra. */
const LAP: Record<number, [number, number]> = {
  0: [4, 6], // até a Detenção, só visitando
  10: [4, 6], // até a Praça Livre
  20: [2, 4], // até a Iara Saneamento
  26: [3, 4], // até a Vila Madalena
  33: [3, 4], // até o Início
};

test('"O que marcou a partida" é igual para quem viu tudo e para quem atualizou a página perto do fim', async ({ browser }) => {
  test.setTimeout(180_000);
  const fast = { reducedMotion: 'reduce' } as const;
  const table = await startTable(browser, ['Ana', 'Bia'], [fast, fast]);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({
    players: { [a.name]: { position: 0 }, [b.name]: { position: 33, cash: 700_000 } },
    properties: {
      umarizal: { owner: a.name, level: 3 },
      'cidade-velha': { owner: a.name, level: 3 },
      'asa-sul': { owner: a.name, level: 5 },
      'lago-sul': { owner: a.name, level: 5 },
      iara: { owner: b.name },
      'vila-madalena': { owner: b.name },
      barra: { owner: b.name },
    },
  });

  // No começo: um negócio e o maior aluguel da partida até ali.
  await a.button('Negociar').click();
  const trade = a.page.getByRole('dialog', { name: 'Negociar' });
  await trade.getByRole('group', { name: 'Você entrega' }).getByRole('spinbutton').fill('100');
  await trade.getByRole('checkbox', { name: /Barra/ }).check();
  await trade.getByRole('button', { name: 'Enviar proposta' }).click();
  await b.confirm('Aceitar');
  await expect(trade).toBeHidden();
  const { eventSeq: early } = (await official(table.code)).state;

  // Depois dele, mais jogadas do que uma recarga traz de volta (80 eventos).
  const positions = new Map<Player, number>([[a, 0], [b, 33]]);
  const turn = async (player: Player, dice: [number, number]): Promise<void> => {
    await player.roll(...dice);
    positions.set(player, (positions.get(player)! + dice[0] + dice[1]) % 40);
    await player.endTurn();
  };
  while ((await official(table.code)).state.eventSeq < early + 95) {
    for (const player of [a, b]) await turn(player, LAP[positions.get(player)!]!);
  }
  while (positions.get(b) !== 33) for (const player of [a, b]) await turn(player, LAP[positions.get(player)!]!);
  await turn(a, LAP[positions.get(a)!]!);

  await a.page.reload();
  await expect(a.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  // Esta tela esqueceu o negócio; a outra ainda o tem no histórico.
  const deal = /fecharam negócio/;
  await b.expectHistory(deal);
  await expect(a.page.getByRole('list', { name: 'Histórico da partida' }).getByText(deal)).toHaveCount(0);

  // Hotel na última parada, por CR$ 2.000.000: nem vendendo tudo dá para pagar.
  await b.roll(2, 4);
  await b.button('Declarar falência').click();
  await b.page.getByRole('dialog').getByRole('button', { name: 'Declarar falência' }).click();

  const highlights = async ({ page }: Player): Promise<string[]> => {
    const list = page.getByRole('dialog', { name: 'Fim de partida' }).getByRole('list', { name: 'O que marcou a partida' });
    await expect(list).toBeVisible();
    return list.getByRole('listitem').allInnerTexts();
  };
  const seen = await highlights(a);
  expect(seen).toEqual(await highlights(b));
  expect(seen.some((line) => deal.test(line))).toBe(true);
  expect(seen.some((line) => line.includes(`${b.name} declarou falência`))).toBe(true);

  // E continua igual para quem atualiza a página já na tela de vitória.
  await b.page.reload();
  expect(await highlights(b)).toEqual(seen);
});

test('aviso das cores: só no Samsung Internet, uma vez, e dispensado para sempre', async ({ browser }) => {
  const phone = devices['Pixel 7'];
  const samsung = {
    ...phone,
    userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36',
  };
  const notice = /Se as cores dos bairros parecerem trocadas/;
  for (const [device, count] of [[samsung, 1], [phone, 0]] as const) {
    const page = await (await browser.newContext({ ...device, locale: 'pt-BR' })).newPage();
    await page.goto('/');
    await page.getByLabel('Seu apelido').fill('Ana');
    await page.getByRole('button', { name: 'Criar partida' }).click();
    await expect(page.locator('[data-codigo]')).toBeVisible();
    await expect(page.getByText(notice)).toHaveCount(count);
    if (count === 0) continue;
    const button = page.getByRole('button', { name: 'Entendi' });
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    await button.tap();
    await expect(page.getByText(notice)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('[data-codigo]')).toBeVisible();
    await expect(page.getByText(notice)).toHaveCount(0);
  }
});

test('a doação é um link para fora, no início e no fim, e nunca durante a partida', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia'], [devices['Pixel 7']]);
  const [first, second] = [players[0]!, players[1]!];
  const link = (page: Page) => page.getByRole('link', { name: /Apoi(ar|e)/ });
  const expectOutside = async (page: Page): Promise<void> => {
    await expect(link(page)).toBeVisible();
    await expect(link(page)).toHaveAttribute('href', BRAND.donationUrl);
    await expect(link(page)).toHaveAttribute('target', '_blank');
    // Sem isto, o outro site saberia de onde a pessoa veio e poderia mexer nesta aba.
    await expect(link(page)).toHaveAttribute('rel', 'noopener noreferrer');
  };
  for (const { page } of players) await expect(link(page)).toHaveCount(0);
  await second.abandon();
  await expect(first.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
  await expectOutside(first.page);
  await second.page.goto('/');
  await expectOutside(second.page);
});

test('fechar "Compartilhar resultado" com Esc volta para a tela de vitória, e não para a mesa', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [players[0]!, players[1]!];
  await second.abandon();
  const victory = first.page.getByRole('dialog', { name: 'Fim de partida' });
  await first.button('Compartilhar resultado').click();
  await expect(first.page.getByRole('dialog')).toHaveCount(2);
  await first.page.keyboard.press('Escape');
  await expect(first.page.getByRole('dialog')).toHaveCount(1);
  await expect(victory).toBeVisible();
  // Sozinha na tela, ela fecha como qualquer outra.
  await first.page.keyboard.press('Escape');
  await expect(victory).toHaveCount(0);
  await expect(first.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
});

for (const [format, options] of [['computador', {}], ['celular', devices['Pixel 7']]] as const) {
  test(`o que estava aberto quando a partida acabou não volta no lugar do tabuleiro: ${format}`, async ({ browser }) => {
    const { players } = await startTable(browser, ['Ana', 'Bia'], [options]);
    const [first, second] = [players[0]!, players[1]!];
    await first.button('Menu').click();
    await expect(first.page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    await second.abandon();
    await expect(first.page.getByRole('dialog', { name: 'Fim de partida' })).toBeVisible();
    await first.button('Ver o tabuleiro').click();
    await expect(first.page.getByRole('dialog')).toHaveCount(0);
  });
}
