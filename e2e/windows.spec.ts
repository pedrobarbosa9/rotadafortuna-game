import { devices, expect, test, type Page } from '@playwright/test';
import { closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

/** O que muda a partida, sai dela ou só escolhe algo na mesma janela. Aqui só se abre e se fecha. */
const NOT_A_WINDOW =
  /^(Lançar dados|Encerrar turno|Tela cheia|Ampliar|Copiar|Sair|Silenciar|Ligar o som|Enviar proposta|Hipotecar|Resgatar|Vender|Construir (casa|hotel)|Casa|Hotel|Propor à mesa|Abandonar$|Voltar|Fechar|Pôr a placa|Ligado|Desligado|Zerar|Somar|Mostrar as dicas)/;
const DEEPEST = 4;

/** As janelas abertas, de baixo para cima, e os botões que se pode apertar na de cima. Com `press`, aperta o que tem esse nome. */
const look = (page: Page, press?: string) =>
  page.evaluate((wanted) => {
    const open = [...document.querySelectorAll('dialog[open]')];
    const buttons = [...(open.at(-1) ?? document.body).querySelectorAll('button')].filter(
      (button) => !button.disabled && button.checkVisibility({ visibilityProperty: true }) && !button.closest('[inert]'),
    );
    const nameOf = (button: HTMLElement): string => (button.getAttribute('aria-label') ?? button.innerText).replace(/\s+/g, ' ').trim();
    if (wanted !== undefined) {
      // Como pelo teclado, com o foco nele. Um clique de verdade acertaria o que estivesse por cima.
      const button = buttons.find((item) => nameOf(item) === wanted);
      button?.focus();
      button?.click();
    }
    return { windows: open.map((dialog) => dialog.getAttribute('aria-label') ?? 'sem nome'), buttons: buttons.map(nameOf) };
  }, press);

/**
 * Abre tudo o que abre alguma coisa, uma janela dentro da outra. Esc, que no celular é o gesto de voltar, precisa fechar
 * só a de cima, e o foco precisa voltar para dentro da página: perdido, quem usa teclado recomeçaria do topo.
 */
async function explore(page: Page, path: string[], seen: Set<string>, problems: string[]): Promise<number> {
  const before = await look(page);
  let opened = 0;
  for (const name of before.buttons) {
    const key = `${before.windows.join('>')}|${name}`;
    if (!name || NOT_A_WINDOW.test(name) || seen.has(key)) continue;
    seen.add(key);
    const here = [...path, name].join(' → ');
    await look(page, name);
    await page.waitForTimeout(80);
    const after = (await look(page)).windows;
    // Trocou de janela, em vez de abrir outra: o resto desta já não existe.
    if (after.length < before.windows.length || (after.length === before.windows.length && after.at(-1) !== before.windows.at(-1))) return opened;
    if (after.length === before.windows.length) continue;
    opened += 1;
    if (path.length < DEEPEST) opened += await explore(page, [...path, name], seen, problems);
    const expected = Math.min((await look(page)).windows.length, after.length) - 1;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const end = (await look(page)).windows;
    if (end.length !== Math.max(expected, 0)) problems.push(`${here}: Esc deixou ${end.length} janelas, e não ${expected}`);
    if (await page.evaluate(() => document.activeElement === document.body)) problems.push(`${here}: o foco se perdeu`);
    if (end.length < before.windows.length) return opened;
  }
  return opened;
}

for (const [format, options, fewest] of [
  ['computador', {}, 60],
  ['celular', devices['Pixel 7'], 60],
] as const) {
  test(`toda janela fecha sozinha e devolve o foco, mesmo uma dentro da outra: ${format}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], [options, options, options]);
    const [a, b] = [table.seats[0]!, table.seats[1]!];
    const errors: string[] = [];
    a.page.on('pageerror', (error) => errors.push(error.message));
    const [mine, theirs] = [{ owner: a.name }, { owner: b.name }];
    await table.arrange({
      properties: { 'cidade-velha': { ...mine, level: 1 }, umarizal: { ...mine, level: 1 }, batel: { ...mine, mortgaged: true }, saci: mine, urca: theirs },
    });
    const problems: string[] = [];
    expect(await explore(a.page, [], new Set(), problems)).toBeGreaterThan(fewest);
    expect(problems).toEqual([]);
    expect(errors).toEqual([]);
  });
}
