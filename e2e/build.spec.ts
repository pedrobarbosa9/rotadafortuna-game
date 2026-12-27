import { devices, expect, test } from '@playwright/test';
import { closeAll, nextDice, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

for (const [format, device] of [['computador', {}], ['celular', devices['Galaxy S9+']]] as const) {
  test(`o fim do turno diz o que falta para construir, e a troca já vem pronta: ${format}`, async ({ browser }) => {
    const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [device, device]);
    const [first, second] = [seats[0]!, seats[1]!];
    await arrange({
      players: { [first.name]: { position: 3 } },
      properties: { 'cidade-velha': { owner: first.name }, umarizal: { owner: second.name } },
    });
    // Só visita: nada a decidir além do que vem depois.
    await first.roll(3, 4);
    const advice = first.page.locator('[data-conselho]');
    await expect(advice).toContainText('é preciso ter o grupo completo');
    await expect(advice).toContainText(`Falta Umarizal, de ${second.name}, para fechar Belém.`);

    await first.button('Propor troca').click();
    const dialog = first.page.getByRole('dialog', { name: 'Negociar' });
    // Já vem com o preço da escritura, e sem dizer para quem o negócio é bom: descobrir isso é parte do jogo.
    await expect(dialog.getByLabel(/^Dinheiro, em mil/).first()).toHaveValue('90');
    await expect(dialog.getByText(/equilibrad|melhor para|Estimativa/)).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Enviar proposta' }).click();

    const ask = second.page.getByRole('button', { name: 'Ver proposta recebida' });
    if (format === 'celular') await ask.click();
    // Quem recebe vê o que muda de mãos e que grupo se fecha, e tira a própria conclusão.
    await expect(second.page.getByText(`${first.name} completa o grupo Belém.`)).toBeVisible();
    await expect(second.page.getByText(/equilibrad|melhor para|Estimativa/)).toHaveCount(0);
    await second.confirm('Aceitar');
    for (const { page } of seats) {
      await expect(page.locator('[data-acontecimento]')).toContainText('Negócio fechado com');
      await expect(page.locator('[data-acontecimento]')).toContainText('completou Belém');
    }
    // O grupo está completo: o conselho vira um botão.
    await expect(advice).toContainText('Belém está completo');
    await first.button('Construir').click();
    const sheet = first.page.getByRole('dialog', { name: 'Meus títulos' });
    await expect(sheet.getByRole('button', { name: 'Construir', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // A última aba cabe inteira, mesmo no celular mais estreito.
    await expect(sheet.getByRole('button', { name: 'Resgatar', exact: true })).toBeInViewport({ ratio: 1 });
    // Tudo o que o cartão do meio da mesa mostra a quem constrói, inclusive por um instante.
    await first.page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const text = document.querySelector('[data-acontecimento]')?.textContent;
        if (text) seen.add(text.replace(/\s+/g, ' '));
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    // Por igual: uma casa em cada terreno, em sequência e sem sair da lista.
    const next = sheet.getByRole('button', { name: /^Casa em Umarizal/ });
    // Depois de a janela terminar de abrir.
    await first.page.waitForTimeout(500);
    const before = await next.boundingBox();
    await sheet.getByRole('button', { name: /^Casa em Cidade Velha/ }).click();
    await expect(sheet.getByRole('button', { name: /^Casa em Cidade Velha/ })).toBeDisabled();
    const why = sheet.getByText('Construa por igual: outro terreno do grupo vem antes.');
    await expect(why).toBeVisible();
    // O motivo inteiro: em um celular não há como ver o que ficou cortado.
    expect(await why.evaluate((line) => line.scrollWidth <= line.clientWidth)).toBe(true);
    // O aviso que apareceu não empurrou o botão seguinte.
    expect(await next.boundingBox()).toEqual(before);
    await sheet.getByRole('button', { name: /^Casa em Umarizal/ }).click();
    await sheet.getByRole('button', { name: /^Casa em Cidade Velha/ }).click();
    await expect(sheet.getByRole('listitem').filter({ hasText: 'Cidade Velha' })).toContainText('2 casas');
    await expect(sheet.getByRole('listitem').filter({ hasText: 'Umarizal' })).toContainText('1 casa');

    // Para a mesa é uma notícia só, que cresce.
    const total = second.page.locator('[data-acontecimento]');
    await expect(total).toContainText(`${first.name} construiu 3 casas`);
    await expect(total).toContainText('CR$ 150.000');
    // O total nunca fica para trás do número de casas.
    const seen = await first.page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
    const totals = seen.flatMap((text) => {
      const [, houses, thousands] = /construiu (\d) casas ?CR\$ (\d+)\.000/.exec(text) ?? [];
      return houses ? [Number(thousands) / Number(houses)] : [];
    });
    expect(totals.length).toBeGreaterThan(0);
    expect(new Set(totals)).toEqual(new Set([50]));
    // No celular, o histórico fica atrás de um botão.
    if (format === 'computador') await second.expectHistory(`${first.name} construiu 3 casas, por CR$ 150.000. Agora: Cidade Velha com 2 casas e Umarizal com 1 casa.`);
  });
}

test('na mesa que deixa construir onde se para, cada parada vale uma casa, sem o grupo', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.chooseRule('Também onde parar'));
  const [first, second] = [seats[0]!, seats[1]!];
  await second.button('Menu').click();
  await expect(second.button(/^Partida personalizada/)).toBeVisible();
  await second.button('Fechar').click();
  await arrange({ properties: { pelourinho: { owner: first.name }, barra: { owner: first.name } } });
  await first.space('barra').click();
  const deed = first.page.getByRole('dialog', { name: 'Barra' });
  await expect(deed.getByText('Complete o grupo de cor ou pare neste terreno para construir.')).toBeVisible();
  await deed.getByRole('button', { name: 'Fechar' }).click();

  await first.roll(2, 3);
  await expect(first.page.locator('[data-conselho]')).toContainText('Você parou em Pelourinho');
  await first.button('Construir').click();
  const sheet = first.page.getByRole('dialog', { name: 'Meus títulos' });
  // Só o terreno da parada: Barra também é de quem joga, mas fica de fora.
  await expect(sheet.getByRole('listitem')).toHaveCount(1);
  await sheet.getByRole('button', { name: /^Casa em Pelourinho/ }).click();
  await expect(second.space('pelourinho')).toHaveAccessibleName(/1 casa/);
  await expect(sheet.getByRole('button', { name: /^Casa em Pelourinho/ })).toHaveCount(0);
});

test('na mesa que deixa construir em qualquer terreno, dá para construir longe do peão, sem o grupo', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.chooseRule('Qualquer terreno seu'));
  const first = table.seats[0]!;
  await table.arrange({ players: { [first.name]: { position: 0 } }, properties: { pelourinho: { owner: first.name }, savassi: { owner: first.name } } });
  await nextDice(4, 6);
  await first.button('Lançar dados').click();
  await expect(first.page.getByText(/^Nesta mesa dá para construir em qualquer terreno seu/)).toBeVisible();
  await first.button('Construir').click();
  const works = first.page.getByRole('dialog', { name: 'Meus títulos' });
  for (const title of ['Pelourinho', 'Savassi']) {
    await works.getByRole('button', { name: new RegExp(`^Casa em ${title}`) }).click();
    await expect(first.page.locator(`[data-casa="${title.toLowerCase()}"]`)).toHaveAccessibleName(/1 casa/);
  }
  // Sem a regra de subir por igual, a segunda casa pode vir logo no mesmo terreno.
  await works.getByRole('button', { name: /^Casa em Pelourinho/ }).click();
  await expect(first.page.locator('[data-casa="pelourinho"]')).toHaveAccessibleName(/2 casas/);
});

test('quem para na Praça Livre leva a festa para um título seu, e lá o aluguel dobra', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [{}, devices['Galaxy S9+']], (host) => host.chooseRule('Com festa'));
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({
    players: { [first.name]: { position: 17 }, [second.name]: { position: 2 } },
    properties: { pelourinho: { owner: first.name }, savassi: { owner: first.name }, boitata: { owner: first.name }, umarizal: { owner: second.name } },
  });
  await expect(second.page.locator('[data-casa="praca-livre"]').first()).toHaveAccessibleName(/quem para aqui leva a festa/);
  await first.roll(1, 2);
  const places = first.page.getByRole('list', { name: 'Seus títulos' }).getByRole('button');
  // Do que mais cobra para o que menos cobra, e só o que é de quem joga.
  await expect(places).toHaveCount(3);
  await expect(places.first()).toContainText('Savassi');
  await first.page.locator('[data-festa="pelourinho"]').click();
  for (const { page } of [first, second]) {
    await expect(page.locator('[data-acontecimento]')).toContainText('levou a festa para Pelourinho');
    await expect(page.locator('[data-casa="pelourinho"]')).toHaveAccessibleName(/em festa, aluguel em dobro/);
    await expect(page.locator('[data-casa="umarizal"]')).not.toHaveAccessibleName(/festa/);
  }
  await first.space('pelourinho').click();
  const deed = first.page.getByRole('dialog', { name: 'Pelourinho' });
  await expect(deed.getByText('Em festa: aluguel em dobro, CR$ 18.000.')).toBeVisible();
  await deed.getByRole('button', { name: 'Fechar' }).click();
  await first.endTurn();

  await second.roll(1, 2);
  await expect(second.page.locator('[data-acontecimento]')).toContainText('em dobro pela festa');
  await first.expectCash(first.name, '1.518.000');
  await second.endTurn();
  // Ela continua lá na volta seguinte.
  await expect(first.space('pelourinho')).toHaveAccessibleName(/em festa/);
});

test('dá para deixar a festa passar, e a escolha não volta a cobrir o fim do turno', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.chooseRule('Com festa'));
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({ festival: 'umarizal', players: { [first.name]: { position: 17 } }, properties: { barra: { owner: first.name }, umarizal: { owner: second.name } } });
  await first.roll(1, 2);
  await expect(first.page.getByText(`Ela está em Umarizal, de ${second.name}, e sai de lá se você a levar.`)).toBeVisible();
  await first.button('Agora não').click();
  await expect(first.button('Encerrar turno')).toBeVisible();
  await expect(first.space('umarizal')).toHaveAccessibleName(/em festa/);
  await first.endTurn();
});

test('com títulos no começo, cada um vê o que recebeu, e a mesa parte com o mesmo patrimônio', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia', 'Caio'], [{}, devices['Galaxy S9+'], {}], async (host) => {
    await host.chooseRule('3 para cada');
  });
  const received = await Promise.all(
    players.map(async ({ page }) => {
      const card = page.locator('[data-acontecimento]');
      await expect(card).toContainText(/Você começa com .+, .+ e .+/);
      return (await card.innerText()).replace(/^[\s\S]*Você começa com /, '').trim().split(/, | e /);
    }),
  );
  // Nove títulos diferentes: ninguém recebeu o de outra pessoa.
  expect(new Set(received.flat()).size).toBe(9);
  await players[0]!.expectHistory(/^Bia começou com /);
  await players[1]!.page.screenshot({ path: test.info().outputPath('comeco.png') });
  await players[0]!.page.screenshot({ path: test.info().outputPath('comeco-mesa.png') });
  // Quem recebeu os mais caros fica com o dinheiro de sempre; os outros, com mais.
  const balances = await players[0]!.page.locator('[data-saldo]').allInnerTexts();
  const cash = balances.map((text) => Number(text.replace(/\D/g, '')));
  expect(Math.min(...cash)).toBe(1_500_000);
});
