import { networkInterfaces } from 'node:os';
import { chromium, expect, firefox, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { GAME_PORT } from './ports';
import { Robot, expectAllAgree, official, seeded } from './robot';
import { Player, closeAll } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const lanAddress = Object.values(networkInterfaces())
  .flatMap((list) => list ?? [])
  .find(({ family, internal }) => family === 'IPv4' && !internal)?.address;

async function enter(page: Page, name: string, code?: string): Promise<string> {
  await page.goto(code ? `/sala/${code}` : '/');
  // Tecla a tecla: no Firefox instalado, o preenchimento direto da ferramenta não avisa a página.
  await page.getByLabel('Seu apelido').pressSequentially(name);
  await page.getByRole('button', { name: code ? 'Entrar em partida' : 'Criar partida' }).click();
  await expect(page.locator(`[data-participante="${name}"]`)).toBeVisible();
  return (await page.locator('[data-codigo]').getAttribute('data-codigo'))!;
}

async function playRounds(code: string, players: Player[], turns: number): Promise<void> {
  const random = seeded(turns * 13);
  const robots = players.map((player) => new Robot(player, random));
  for (;;) {
    await Promise.all(robots.map((robot) => robot.step()));
    const { state } = await official(code);
    if (state.turn > turns || state.phase === 'GAME_OVER') break;
  }
  await expectAllAgree(code, players);
}

test('quem hospeda usa localhost e os outros entram pelo endereço da rede local', async ({ browser }) => {
  test.skip(!lanAddress, 'Este computador não está em uma rede.');
  test.setTimeout(180_000);
  const baseURL = `http://${lanAddress}:${GAME_PORT}`;
  const host = await (await browser.newContext()).newPage();
  const code = await enter(host, 'Ana');
  const players = [new Player('Ana', host)];
  // Um celular e outro computador, pelo IP. Em http comum, parte das funções do navegador não existe.
  for (const [name, viewport] of [
    ['Bia', { width: 390, height: 844 }],
    ['Caio', { width: 1280, height: 800 }],
  ] as const) {
    const page = await (await browser.newContext({ baseURL, viewport })).newPage();
    await enter(page, name, code);
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
    players.push(new Player(name, page));
  }

  // O convite copiado na rede leva ao endereço certo, mesmo sem a área de transferência moderna.
  const guest = players[2]!.page;
  await guest.getByRole('button', { name: 'Copiar convite' }).click();
  await expect(guest.getByText('Convite copiado. É só colar na conversa.')).toBeVisible();

  await players[0]!.button('Iniciar partida').click();
  for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await playRounds(code, players, 6);

  // Atualizar a página pela rede também recupera o lugar.
  await guest.reload();
  await expect(guest.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await expectAllAgree(code, players);
});

for (const [obstacle, block] of [
  ['bloqueado', (context: BrowserContext) => context.addInitScript(() => Reflect.deleteProperty(window, 'WebSocket'))],
  // Pior que recusar: a rede engole a tentativa e nunca responde.
  ['sem resposta', (context: BrowserContext) => context.routeWebSocket(/socket\.io/, () => undefined)],
] as const) {
  test(`com WebSocket ${obstacle}, a conexão por HTTP comum joga igual`, async ({ browser }) => {
    test.setTimeout(120_000);
    const players: Player[] = [];
    let code = '';
    for (const name of ['Ana', 'Bia']) {
      const context = await browser.newContext();
      await block(context);
      const page = await context.newPage();
      code = await enter(page, name, code || undefined);
      players.push(new Player(name, page));
    }
    await players[0]!.button('Iniciar partida').click();
    for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    await playRounds(code, players, 4);
  });
}

test('Chrome, Edge e Firefox instalados jogam na mesma mesa', async () => {
  test.setTimeout(240_000);
  const launchers: [string, () => Promise<Browser>][] = [
    ['Chrome', () => chromium.launch({ channel: 'chrome' })],
    ['Edge', () => chromium.launch({ channel: 'msedge' })],
    ['Firefox', () => firefox.launch({ channel: 'moz-firefox' })],
  ];
  const opened: Browser[] = [];
  const missing: string[] = [];
  const players: Player[] = [];
  let code = '';
  try {
    for (const [name, launch] of launchers) {
      const browser = await launch().catch((error: Error) => {
        missing.push(`${name}: ${error.message.split('\n')[0]}`);
        return null;
      });
      if (!browser) continue;
      opened.push(browser);
      const page = await (await browser.newContext({ baseURL: `http://localhost:${GAME_PORT}` })).newPage();
      code = await enter(page, name, code || undefined);
      players.push(new Player(name, page));
    }
    test.info().annotations.push({ type: 'navegadores', description: `${players.map(({ name }) => name).join(', ')}. ${missing.join(' ')}` });
    console.log(`Navegadores na mesa: ${players.map(({ name }) => name).join(', ')}. Ausentes: ${missing.join('; ') || 'nenhum'}`);
    test.skip(players.length < 2, 'É preciso ter ao menos dois navegadores instalados.');
    await players[0]!.button('Iniciar partida').click();
    for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    await playRounds(code, players, players.length * 2);
  } finally {
    await Promise.all(opened.map((browser) => browser.close()));
  }
});

test('conexão recusada pelo limite por endereço: a página diz o motivo e volta sozinha quando há vaga', async ({ page }) => {
  // É a resposta do servidor (apps/server/test/operation.test.ts confere a de verdade, com 403 e mensagem).
  const message = 'Há conexões demais abertas neste endereço de rede. Feche as abas do jogo que não estiver usando.';
  await page.route('**/socket.io/**', (route) =>
    route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 4, message }) }),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toHaveText(message);
  await page.unroute('**/socket.io/**');
  await expect(page.getByRole('alert')).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Criar partida' })).toBeEnabled();
});
