import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type BrowserContextOptions, type Page } from '@playwright/test';
import { closeAll, nextDice, openLobby, startTable, type Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const PHONE: BrowserContextOptions = { ...devices['Pixel 7'], viewport: { width: 384, height: 673 } };
const DESK: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const FORMATS: [string, BrowserContextOptions][] = [
  ['computador', DESK],
  ['celular', PHONE],
];
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
/**
 * Experimental, e exige que tudo o que se lê no botão apareça junto e na mesma ordem no nome falado. Casas e
 * jogadores começam pelo nome visível, como manda a norma, e completam com cidade, situação e preço.
 */
const IGNORED = ['label-content-name-mismatch'];

/**
 * Botões desabilitados cujo texto não se lê. As normas os dispensam de contraste, e por isso o axe os
 * ignora, mas na mesa eles dizem o que ainda não pode ser feito.
 */
function fadedButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Color = [number, number, number, number];
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const parse = (value: string): Color => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = value;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255];
    };
    const over = (top: Color, alpha: number, base: Color): Color =>
      [0, 1, 2].map((i) => top[i]! * alpha + base[i]! * (1 - alpha)).concat(1) as Color;
    const luminance = (color: Color): number => {
      const [r, g, b] = color.slice(0, 3).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    /** Cor que se vê atrás do elemento, somando os fundos translúcidos até um opaco. */
    const backdrop = (element: Element | null): Color => {
      if (!element) return [255, 255, 255, 1];
      const own = parse(getComputedStyle(element).backgroundColor);
      return own[3] === 1 ? own : over(own, own[3], backdrop(element.parentElement));
    };
    const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    return [...root.querySelectorAll<HTMLButtonElement>('button:disabled')]
      .filter((button) => button.checkVisibility() && button.innerText.trim() !== '')
      .flatMap((button) => {
        const style = getComputedStyle(button);
        const opacity = Number(style.opacity);
        const behind = backdrop(button.parentElement);
        const own = parse(style.backgroundColor);
        const face = over(own, own[3] * opacity, behind);
        const ink = over(parse(style.color), opacity, face);
        const [light, dark] = [luminance(face), luminance(ink)].sort((a, b) => b - a);
        const ratio = (light! + 0.05) / (dark! + 0.05);
        return ratio >= 3 ? [] : [`${button.innerText.replace(/\s+/g, ' ')}: ${ratio.toFixed(1)}`];
      });
  });
}

/** Passa o axe e a conferência dos desabilitados, e junta o que houver de errado com o nome da tela. */
class Inspector {
  readonly problems: string[] = [];

  async look(page: Page, where: string): Promise<void> {
    // Cores no meio de uma transição não são as que a pessoa vê.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.playState === 'running' && animation.effect?.getComputedTiming().endTime !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const { violations } = await new AxeBuilder({ page }).withTags(RULES).disableRules(IGNORED).analyze();
    for (const { id, nodes } of violations) {
      for (const node of nodes) {
        const [check] = [...node.any, ...node.all, ...node.none];
        this.problems.push(`${where} | ${id} | ${node.html.slice(0, 110)} | ${check?.message.slice(0, 140)}`);
      }
    }
    for (const button of await fadedButtons(page)) this.problems.push(`${where} | desabilitado ilegível | ${button}`);
  }
}

for (const [format, device] of FORMATS) {
  test(`início, convite e lobby: ${format}`, async ({ browser }) => {
    const inspector = new Inspector();
    const { code, players } = await openLobby(browser, ['Ana', 'Bia'], [device, device]);
    const [ana, bia] = [players[0]!, players[1]!];
    await inspector.look(ana.page, 'lobby do anfitrião');
    await ana.button('QR Code').click();
    await inspector.look(ana.page, 'QR Code');
    await ana.button('Fechar').click();
    await ana.page.getByText('Personalizar', { exact: true }).click();
    await inspector.look(ana.page, 'lobby com todas as regras abertas');
    await ana.button('Ver regras').click();
    const questions = ana.page.getByRole('dialog', { name: 'Como jogar' }).locator('summary');
    for (const question of await questions.all()) await question.click();
    await inspector.look(ana.page, 'regras, com todas as dúvidas abertas');
    await ana.button('Fechar').click();
    await inspector.look(bia.page, 'lobby do convidado');
    const visitor = await (await browser.newContext({ ...device, locale: 'pt-BR' })).newPage();
    await visitor.goto('/');
    await expect(visitor.getByText(/Sem cadastro\. Guardamos só/)).toBeVisible();
    await inspector.look(visitor, 'início');
    await visitor.goto(`/#/sala/${code}`);
    await expect(visitor.getByText('Mesa de Ana')).toBeVisible();
    // O aviso aparece também para quem chega pelo convite, antes de informar o apelido.
    await expect(visitor.getByText(/apagamos tudo após 30 dias sem atividade/)).toBeVisible();
    await inspector.look(visitor, 'convite');
    await bia.page.goto('/');
    await expect(bia.button(/^Voltar à sala/)).toBeVisible();
    await inspector.look(bia.page, 'início com um lugar guardado');
    await bia.button('Preferências').click();
    await inspector.look(bia.page, 'preferências');
    expect(inspector.problems).toEqual([]);
  });

  test(`decisões, janelas e vitória: ${format}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const inspector = new Inspector();
    const table = await startTable(browser, ['Ana', 'Bia'], [device, device], (host) => host.chooseRule('Com leilão'));
    const [a, b] = [table.seats[0]!, table.seats[1]!];
    const close = (player: Player): Promise<void> => player.button('Fechar').click();
    await inspector.look(a.page, 'lançar dados');
    await inspector.look(b.page, 'esperar a vez');

    await nextDice(3, 4);
    await a.button('Lançar dados').click();
    await expect(a.button('Comprar')).toBeEnabled();
    await inspector.look(a.page, 'comprar');
    await a.button('Mandar a leilão').click();
    await expect(a.button('Sair do leilão')).toBeVisible();
    await inspector.look(a.page, 'leilão');
    await a.button('Sair do leilão').click();
    await expect(a.page.getByText('Aguarde o fim da disputa')).toBeVisible();
    await b.button('Sair do leilão').click();
    await expect(a.button('Encerrar turno')).toBeEnabled();
    await inspector.look(a.page, 'encerrar turno');

    await table.arrange({
      properties: {
        'cidade-velha': { owner: a.name, level: 1 },
        umarizal: { owner: a.name },
        pelourinho: { owner: a.name, mortgaged: true },
        saci: { owner: a.name },
        barra: { owner: b.name },
      },
    });
    await a.space('cidade-velha').click();
    await inspector.look(a.page, 'escritura própria, com ações recusadas');
    await close(a);
    await a.space('barra').click();
    await inspector.look(a.page, 'escritura alheia');
    await close(a);
    await a.page.locator(`[data-jogador="${b.name}"]`).click();
    await inspector.look(a.page, 'jogador');
    await close(a);
    await a.button('Negociar').click();
    await inspector.look(a.page, 'negociação vazia');
    await a.page.getByRole('dialog').getByRole('checkbox', { name: /Saci/ }).check();
    await inspector.look(a.page, 'negociação incompleta');
    // Marcado, o título muda de fundo, e o aviso em cima dele é o que ninguém pode deixar de ler.
    await a.page.getByRole('dialog').getByRole('checkbox', { name: /Pelourinho.*Hipotecado/ }).check();
    await inspector.look(a.page, 'negociação com um título hipotecado marcado');
    await close(a);
    if (device === PHONE) {
      await a.button('Títulos').click();
      for (const tab of ['Todos', 'Construir', 'Vender', 'Hipotecar', 'Resgatar']) {
        await a.page.getByRole('group', { name: 'O que fazer' }).getByRole('button', { name: tab }).click();
        await inspector.look(a.page, `títulos: ${tab}`);
      }
      await close(a);
      await a.button('Histórico').click();
      await inspector.look(a.page, 'histórico');
      await close(a);
    }
    await a.button('Menu').click();
    await inspector.look(a.page, 'menu');
    await close(a);
    await a.button('Encerrar turno').click();

    await table.arrange({ players: { [b.name]: { position: 10, jailed: true, cash: 20_000 } } });
    await expect(b.button('Tentar uma dupla')).toBeEnabled();
    await inspector.look(b.page, 'detenção sem dinheiro para a fiança');
    await nextDice(1, 1);
    await b.button('Tentar uma dupla').click();
    await expect(b.page.locator('.carta-virar')).toBeVisible();
    await inspector.look(b.page, 'carta');
    await b.button('Entendi').click();

    // O caminho da carta varia; a dívida impagável é montada de propósito na vez seguinte.
    const table2 = await startTable(browser, ['Caio', 'Duda'], [device, device]);
    const [c, d] = [table2.seats[0]!, table2.seats[1]!];
    await table2.arrange({
      players: { [c.name]: { position: 36, cash: 10_000 } },
      properties: { 'asa-sul': { owner: d.name, level: 5 }, 'lago-sul': { owner: d.name, level: 5 }, saci: { owner: c.name } },
    });
    await nextDice(1, 2);
    await c.button('Lançar dados').click();
    await expect(c.button('Declarar falência')).toBeEnabled();
    await inspector.look(c.page, 'dívida impagável');
    await c.button('Declarar falência').click();
    await inspector.look(c.page, 'confirmar falência');
    await c.page.getByRole('dialog').getByRole('button', { name: 'Declarar falência' }).click();
    await expect(d.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
    await inspector.look(d.page, 'vitória');
    expect(inspector.problems).toEqual([]);
  });

  test(`a festa e as horas do dia: ${format}`, async ({ browser }) => {
    const inspector = new Inspector();
    const table = await startTable(browser, ['Ana', 'Bia'], [device, device], (host) => host.chooseRule('Com festa'));
    const [a, b] = [table.seats[0]!, table.seats[1]!];
    // Uma tarde e uma noite inteiras: o texto claro fica por cima do cenário.
    for (const [hour, turn] of [['tarde', 19], ['noite', 27]] as const) {
      await table.arrange({ turn });
      await expect(a.page.locator('.panorama')).toHaveAttribute('data-hora', hour);
      await inspector.look(a.page, `lançar dados, ${hour}`);
      await inspector.look(b.page, `esperar a vez, ${hour}`);
    }
    await table.arrange({
      festival: 'umarizal',
      players: { [a.name]: { position: 17 } },
      properties: { barra: { owner: a.name }, saci: { owner: a.name }, umarizal: { owner: b.name } },
    });
    await nextDice(1, 2);
    await a.button('Lançar dados').click();
    await expect(a.page.getByText('Para onde vai a festa?')).toBeVisible();
    await inspector.look(a.page, 'escolher para onde vai a festa');
    await inspector.look(b.page, 'esperar a escolha da festa');
    await a.page.locator('[data-festa="barra"]').click();
    await expect(a.button('Encerrar turno')).toBeEnabled();
    await inspector.look(a.page, 'encerrar o turno à noite, com a festa em um título');
    await a.space('praca-livre').click();
    await inspector.look(a.page, 'explicação da Praça Livre');
    expect(inspector.problems).toEqual([]);
  });

  // À parte: uma partida montada pelo teste não tem como ser refeita.
  test(`proposta de encerrar, patrimônio e replay: ${format}`, async ({ browser }) => {
    const inspector = new Inspector();
    // Só quem vence precisa do aparelho: no celular, o botão de abandonar fica em outra janela.
    const { players } = await startTable(browser, ['Ana', 'Bia'], [device]);
    const [first, second] = [players[0]!, players[1]!];
    await second.fromMenu('Encerrar por acordo');
    await inspector.look(second.page, 'propor o fim');
    await second.button('Propor à mesa').click();
    const respond = first.button('Encerrar a partida? Responder');
    await expect(respond.or(first.button('Concordar'))).toBeVisible();
    if (await respond.isVisible()) await respond.click();
    await inspector.look(first.page, 'proposta de encerrar');
    await inspector.look(second.page, 'esperar a resposta');
    await first.button('Continuar jogando').click();
    await second.abandon();
    await first.button('Ver a fortuna turno a turno').click();
    await expect(first.page.getByRole('slider', { name: 'Momento da partida' })).toBeVisible();
    await inspector.look(first.page, 'gráfico do patrimônio');
    await first.button('Rever a partida').click();
    await expect(first.page.getByRole('region', { name: 'Controles do replay' })).toBeVisible();
    const chart = first.page.getByRole('list', { name: 'Patrimônio nesta jogada' });
    if (!(await chart.isVisible())) await first.button('Gráfico do patrimônio').click();
    await chart.getByRole('button').first().click();
    await inspector.look(first.page, 'replay com o gráfico');
    expect(inspector.problems).toEqual([]);
  });
}

test('leitor de tela: fala a vez, a carta e o aluguel, dentro e fora das janelas', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [DESK, PHONE]);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({
    players: { [a.name]: { position: 15 }, [b.name]: { position: 4 } },
    properties: { 'rio-vermelho': { owner: a.name } },
    nextCard: 'op-pastel',
  });
  const spoken = (player: Player) => player.page.locator('[data-anuncios]').first();
  // Nada antigo é falado ao entrar: a região começa vazia.
  await expect(spoken(a).locator('p')).toHaveCount(0);
  await expect(spoken(a)).toHaveAttribute('aria-live', 'polite');

  await nextDice(1, 2);
  await a.button('Lançar dados').click();
  // A carta é falada enquanto está na tela, e não só depois de dispensada.
  await expect(a.page.locator('.carta-virar')).toBeVisible();
  for (const player of [a, b]) await expect(spoken(player)).toContainText(`${a.name} tirou a carta Pastel esgotado`);
  for (const player of [a, b]) await player.page.locator('.carta-virar').getByRole('button').click();

  // Com uma janela aberta, o navegador silencia o resto da página: quem fala é a da própria janela.
  await b.space('barra').click();
  const inside = b.page.getByRole('dialog', { name: 'Barra' }).locator('[data-anuncios]');
  await a.button('Encerrar turno').click();
  await expect(inside).toContainText('Sua vez.');
  await expect(spoken(a)).toContainText(`Vez de ${b.name}.`);
  await b.button('Fechar').click();

  await nextDice(1, 2);
  await b.button('Lançar dados').click();
  for (const player of [a, b]) await expect(spoken(player)).toContainText('de aluguel a');
});

test('teclado: toda janela devolve o foco a quem a abriu, ou à decisão se ele não existe mais', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [PHONE, DESK]);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  const properties = { 'cidade-velha': { owner: a.name }, umarizal: { owner: a.name }, barra: { owner: b.name } };
  await table.arrange({ properties });

  for (const player of [a, b]) {
    const isDesk = player.page.viewportSize()!.width > 1000;
    const openers = [
      player.space('barra'),
      player.page.locator(`[data-jogador="${a.name}"]`),
      player.button('Negociar'),
      player.button('Menu'),
      ...(isDesk ? [] : [player.button('Títulos'), player.button('Histórico')]),
    ];
    for (const opener of openers) {
      await opener.focus();
      await player.page.keyboard.press('Enter');
      await expect(player.page.getByRole('dialog')).toBeVisible();
      await player.page.keyboard.press('Escape');
      await expect(player.page.getByRole('dialog')).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  }

  // Janela sobre janela: fechar a de cima volta para a de baixo.
  if (a.page.viewportSize()!.width < 1000) {
    await a.button('Títulos').click();
    const item = a.page.getByRole('dialog', { name: 'Meus títulos' }).getByRole('button', { name: /Umarizal/ });
    await item.focus();
    await a.page.keyboard.press('Enter');
    await expect(a.page.getByRole('dialog', { name: 'Umarizal' })).toBeVisible();
    await a.page.keyboard.press('Escape');
    await expect(item).toBeFocused();
    await a.page.keyboard.press('Escape');
    await expect(a.button('Títulos')).toBeFocused();
  }

  // Quem abriu sumiu: o botão da proposta recebida some quando ela é respondida.
  await a.button('Negociar').click();
  const trade = a.page.getByRole('dialog', { name: 'Negociar' });
  if (a.page.viewportSize()!.width < 1000) {
    await trade.getByRole('checkbox', { name: /Umarizal/ }).check();
    await trade.getByRole('group', { name: 'Lado da proposta' }).getByRole('button').last().click();
    await trade.getByRole('checkbox', { name: /Barra/ }).check();
  } else {
    await trade.getByRole('checkbox', { name: /Umarizal/ }).check();
    await trade.getByRole('checkbox', { name: /Barra/ }).check();
  }
  await trade.getByRole('button', { name: 'Enviar proposta' }).click();
  await expect(trade).toHaveCount(0);
  const focusLost = (page: Page): Promise<boolean> => page.evaluate(() => document.activeElement === document.body);
  expect(await focusLost(a.page)).toBe(false);
  const phone = a.page.viewportSize()!.width < 1000 ? a : b;
  if (phone === b) {
    await b.button('Ver proposta recebida').click();
    await b.button('Recusar').click();
    await expect(b.page.getByRole('dialog')).toHaveCount(0);
    expect(await focusLost(b.page)).toBe(false);
    await expect(b.page.getByRole('region', { name: 'Sua decisão' })).toBeFocused();
  }
});
