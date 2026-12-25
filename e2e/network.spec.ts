import { networkInterfaces } from 'node:os';
import { chromium, expect, firefox, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { CONTROL_PORT, GAME_PORT } from './ports';
import { Robot, expectAllAgree, official, seeded } from './robot';
import { Player, closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const lanAddress = Object.values(networkInterfaces())
  .flatMap((list) => list ?? [])
  .find(({ family, internal }) => family === 'IPv4' && !internal)?.address;

async function enter(page: Page, name: string, code?: string): Promise<string> {
  await page.goto(code ? `/#/sala/${code}` : '/');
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

  // Um QR Code com "localhost" levaria o celular a lugar nenhum: só aparece para quem abriu pela rede.
  await guest.getByRole('button', { name: 'QR Code' }).click();
  await expect(guest.getByRole('img', { name: 'QR Code do convite' })).toBeVisible();
  await expect(guest.getByRole('dialog')).toContainText(`${lanAddress}:${GAME_PORT}, código ${code}`);
  await guest.getByRole('button', { name: 'Fechar' }).click();
  await host.getByRole('button', { name: 'QR Code' }).click();
  await expect(host.getByRole('dialog')).toContainText('Abra pelo endereço de rede');
  await expect(host.getByRole('img', { name: 'QR Code do convite' })).toHaveCount(0);
  await host.getByRole('button', { name: 'Fechar' }).click();

  await players[0]!.confirm('Iniciar partida');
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
    await players[0]!.confirm('Iniciar partida');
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
    await players[0]!.confirm('Iniciar partida');
    for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
    await playRounds(code, players, players.length * 2);
  } finally {
    await Promise.all(opened.map((browser) => browser.close()));
  }
});

/** Uma mesa em que a rede do primeiro jogador pode ser "congelada", como a de um celular bloqueado no bolso. */
async function tableWithFreezer(browser: Browser): Promise<{ frozen: Player; other: Player; freeze(how: 'ouvido' | 'tudo' | null): void }> {
  const contexts = [await browser.newContext(), await browser.newContext()];
  let state: 'ouvido' | 'tudo' | null = null;
  /** Conexões abertas antes de congelar. As novas funcionam. */
  let generation = 0;
  const players: Player[] = [];
  let code = '';
  for (const [index, name] of ['Ana', 'Bia'].entries()) {
    const page = await contexts[index]!.newPage();
    if (index === 0) {
      await page.routeWebSocket(/socket\.io/, (socket) => {
        const own = generation;
        const server = socket.connectToServer();
        const isCut = (direction: 'ouvido' | 'tudo'): boolean => own < generation && (state === 'tudo' || state === direction);
        socket.onMessage((message) => void (isCut('tudo') || server.send(message)));
        server.onMessage((message) => void (isCut('ouvido') || socket.send(message)));
      });
    }
    code = await enter(page, name, code || undefined);
    players.push(new Player(name, page));
  }
  await players[0]!.confirm('Iniciar partida');
  for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await fetch(`http://127.0.0.1:${CONTROL_PORT}/cenario`, {
    method: 'POST',
    body: JSON.stringify({ code, properties: { barra: { owner: 'Bia' } } }),
  });
  for (const { page } of players) await expect(page.locator('[data-casa="barra"]')).toHaveAccessibleName(/pertence a Bia/, { timeout: 15_000 });
  // Dá tempo de sair do HTTP inicial para o WebSocket, que é o que o teste corta.
  await players[0]!.page.waitForTimeout(800);
  return {
    frozen: players[0]!,
    other: players[1]!,
    freeze(how) {
      if (how) generation += 1;
      state = how;
    },
  };
}

/** O que o navegador avisa ao desbloquear o aparelho ou voltar para a aba. */
const wake = (page: Page, event: 'visibilitychange' | 'pageshow'): Promise<void> =>
  page.evaluate((name) => {
    if (name === 'pageshow') window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    else document.dispatchEvent(new Event('visibilitychange'));
  }, event);

/** O outro faz algo que o congelado não fica sabendo: propõe um negócio, que não depende da vez. */
async function missAnUpdate({ frozen, other }: { frozen: Player; other: Player }): Promise<void> {
  await other.page.getByRole('button', { name: 'Negociar' }).first().click();
  const dialog = other.page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByRole('checkbox', { name: /Barra/ }).check();
  await dialog.getByRole('spinbutton').last().fill('150');
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click();
  await expect(dialog).toBeHidden();
  await frozen.page.waitForTimeout(300);
  await expect(frozen.page.getByText(`${other.name} quer negociar`)).toBeHidden();
}

for (const event of ['visibilitychange', 'pageshow'] as const) {
  test(`ao voltar à página (${event}), a mesa se atualiza na hora, sem esperar a próxima jogada`, async ({ browser }) => {
    const table = await tableWithFreezer(browser);
    table.freeze('ouvido');
    await missAnUpdate(table);
    table.freeze(null);
    await wake(table.frozen.page, event);
    await expect(table.frozen.page.getByText('Bia quer negociar')).toBeVisible({ timeout: 1_500 });
  });
}

test('se a conexão morreu com o aparelho bloqueado, a página troca de conexão em segundos', async ({ browser }) => {
  const table = await tableWithFreezer(browser);
  table.freeze('tudo');
  await missAnUpdate(table);
  await wake(table.frozen.page, 'visibilitychange');
  // Sozinha, a queda só seria percebida depois de 20 segundos.
  await expect(table.frozen.page.getByText('Bia quer negociar')).toBeVisible({ timeout: 6_000 });
  await expect(table.frozen.page.getByRole('alert')).toBeHidden();
});

test('quando a internet volta, a página reconecta já, e não na próxima tentativa', async ({ browser }) => {
  // Em `localhost` a biblioteca ignora, de propósito, o aviso de que a rede caiu.
  test.skip(!lanAddress, 'Este computador não está em uma rede.');
  const context = await browser.newContext({ baseURL: `http://${lanAddress}:${GAME_PORT}` });
  const page = await context.newPage();
  await enter(page, 'Ana');
  await context.setOffline(true);
  await expect(page.getByRole('alert')).toContainText('Sem conexão');
  // Tempo de as tentativas automáticas ficarem espaçadas.
  await page.waitForTimeout(6_000);
  await context.setOffline(false);
  await expect(page.getByRole('alert')).toBeHidden({ timeout: 1_000 });
  await expect(page.locator('[data-participante="Ana"]')).not.toContainText('Sem conexão');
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

test('o relógio do leilão acompanha o do servidor, com o aparelho na hora errada e um aviso atrasado na rede', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [], async (host) => {
    await host.chooseRule('Com leilão');
    // Todo aviso que chega espera a vez dele; o primeiro lance fica três segundos preso, e nada se perde nem troca de ordem.
    await host.page.context().addInitScript(() => {
      const wrongHour = 7 * 60_000;
      const { now } = Date;
      Date.now = () => now() + wrongHour;
      const { set } = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage')!;
      let line = Promise.resolve();
      let isHeld = false;
      Object.defineProperty(WebSocket.prototype, 'onmessage', {
        configurable: true,
        set(this: WebSocket, handler: (event: MessageEvent) => void) {
          set!.call(this, (event: MessageEvent) => {
            const isBid = !isHeld && String(event.data).includes('BID_PLACED');
            isHeld ||= isBid;
            line = line.then(() => (isBid ? new Promise<void>((done) => setTimeout(done, 3_000)) : undefined)).then(() => handler(event));
          });
        },
      });
    });
  });
  const [ana, bia] = table.players as [Player, Player];
  await ana.page.reload();
  await expect(ana.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  const first = table.seats[0]!;
  await first.roll(1, 2);
  await first.button('Mandar a leilão').click();
  const clock = ana.page.getByLabel(/segundos restantes$/);
  await expect(clock).toBeVisible();
  await bia.page.locator('[data-decisao]').getByRole('button', { name: /mil$/ }).first().click();
  await expect(ana.page.getByText('Maior lance: Bia')).toBeVisible();

  for (let i = 0; i < 6; i++) {
    const shown = Number.parseInt((await clock.innerText()).trim(), 10);
    const { timer } = (await official(table.code)).state.auction!;
    const real = Math.ceil((timer.remainingMs - (Date.now() - timer.runningSince!)) / 1_000);
    expect(Math.abs(shown - real), `na tela ${shown}, no servidor ${real}`).toBeLessThanOrEqual(1);
    await ana.page.waitForTimeout(700);
  }
});
