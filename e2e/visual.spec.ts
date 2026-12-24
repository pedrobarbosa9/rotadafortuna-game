import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { closeAll, nextDice, startTable, type Table } from './support';

/**
 * A aparência da mesa, comparada com imagens guardadas em `visual.spec.ts-snapshots`. Mudou de propósito? Veja a
 * diferença em `test-results`, rode `npm run test:visual -- --update-snapshots` e olhe cada imagem antes de guardá-la.
 */

test.afterEach(({ browser }) => closeAll(browser));

const SCREEN = { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' as const, locale: 'pt-BR' };

/** O que muda de uma partida para outra: apelidos e saldos, histórico (tem a hora) e código da sala. */
const dynamic = (page: Page): Locator[] => [
  page.locator('[data-jogador]'),
  page.getByLabel('Histórico da partida'),
  page.getByRole('button', { name: /^Sala / }),
];

async function expectLooks(page: Page, name: string, target: Locator | Page = page): Promise<void> {
  // Os avisos de quem voltou depois de o cenário religar o servidor somem sozinhos, cada um na sua hora.
  const notices = page.getByRole('button', { name: 'Dispensar aviso' });
  while ((await notices.count()) > 0) await notices.first().click();
  // Sem o foco e o cursor de quem acabou de clicar, e com as fontes já no lugar.
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
  });
  await expect(target as Page).toHaveScreenshot(`${name}.png`, { mask: dynamic(page), maskColor: '#888888', animations: 'disabled' });
}

const board = (page: Page): Locator => page.getByRole('region', { name: 'Tabuleiro' });

/** A mesma mesa sempre: quem joga primeiro também muda a cor em destaque. */
async function fixedTable(...args: Parameters<typeof startTable>): Promise<Table> {
  const table = await startTable(...args);
  await table.arrange({ order: table.players.map(({ name }) => name) });
  return table;
}

const spread = (owner: string, ...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { owner }]));

test('começo: todos no Início e nada comprado', async ({ browser }) => {
  const { players } = await fixedTable(browser, ['Ana', 'Bia', 'Caio'], [SCREEN, SCREEN, SCREEN]);
  await expectLooks(players[0]!.page, 'comeco');
});

test('meio: donos, hipoteca, casas e alguém detido', async ({ browser }) => {
  const table = await fixedTable(browser, ['Ana', 'Bia', 'Caio'], [SCREEN, SCREEN, SCREEN]);
  await table.arrange({
    order: ['Ana', 'Bia', 'Caio'],
    players: { Ana: { position: 24 }, Bia: { position: 10, jailed: true }, Caio: { position: 37 } },
    properties: {
      ...spread('Ana', 'umarizal', 'saci'),
      pelourinho: { owner: 'Bia', level: 1 },
      'rio-vermelho': { owner: 'Bia', level: 2 },
      barra: { owner: 'Bia', level: 2 },
      urca: { owner: 'Caio', mortgaged: true },
    },
  });
  await expectLooks(table.players[0]!.page, 'meio');
});

test('fim: grupos completos com hotéis', async ({ browser }) => {
  const table = await fixedTable(browser, ['Ana', 'Bia'], [SCREEN, SCREEN]);
  await table.arrange({
    order: ['Ana', 'Bia'],
    players: { Ana: { position: 1 }, Bia: { position: 39 } },
    properties: {
      pelourinho: { owner: 'Ana', level: 5 },
      'rio-vermelho': { owner: 'Ana', level: 5 },
      barra: { owner: 'Ana', level: 5 },
      'asa-sul': { owner: 'Bia', level: 5 },
      'lago-sul': { owner: 'Bia', level: 4 },
      saci: { owner: 'Bia' },
    },
  });
  await expectLooks(table.players[0]!.page, 'fim');
});

test('seis peões na mesma casa, e quatro em outra ao serem detidos', async ({ browser }) => {
  const names = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Flor'];
  const table = await fixedTable(browser, names, names.map(() => SCREEN));
  const { page } = table.players[0]!;
  await table.arrange({ order: names, players: Object.fromEntries(names.map((name) => [name, { position: 11 }])) });
  await expectLooks(page, 'peoes-juntos', board(page));
  const jailed = names.slice(1, 5).map((name) => [name, { position: 10, jailed: true }] as const);
  await table.arrange({ order: names, players: { ...Object.fromEntries(jailed), Ana: { position: 10 }, Flor: { position: 10 } } });
  await expectLooks(page, 'peoes-detidos', board(page));
});

test('celular: tabuleiro inteiro e ampliado', async ({ browser }) => {
  const phone = { ...devices['Pixel 7'], reducedMotion: 'reduce' as const, locale: 'pt-BR' };
  const table = await fixedTable(browser, ['Ana', 'Bia'], [phone, phone]);
  const { page } = table.players[0]!;
  await table.arrange({
    order: ['Ana', 'Bia'],
    players: { Ana: { position: 6 }, Bia: { position: 24 } },
    properties: { umarizal: { owner: 'Ana' }, pelourinho: { owner: 'Bia', level: 3 }, 'rio-vermelho': { owner: 'Bia', level: 3 }, barra: { owner: 'Bia', level: 3 } },
  });
  await expectLooks(page, 'celular', board(page));
  await table.players[0]!.button('Ampliar o tabuleiro').tap();
  await expect(table.players[0]!.button('Ver o tabuleiro inteiro')).toBeVisible();
  await expectLooks(page, 'celular-ampliado', board(page));
});

test('escritura e compra', async ({ browser }) => {
  const table = await fixedTable(browser, ['Ana', 'Bia'], [SCREEN, SCREEN]);
  const [ana] = table.players as [Table['players'][0]];
  await nextDice(1, 2);
  await ana.button('Lançar dados').click();
  await expect(ana.button('Comprar')).toBeVisible();
  await expectLooks(ana.page, 'compra', ana.page.locator('[data-decisao]'));
  await ana.space('umarizal').click();
  await expectLooks(ana.page, 'escritura', ana.page.getByRole('dialog'));
});
