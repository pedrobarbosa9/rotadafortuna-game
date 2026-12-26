import { devices, expect, test } from '@playwright/test';
import { closeAll, startTable } from './support';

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
    // O preço sugerido deixa a troca equilibrada: basta enviar.
    await expect(dialog.locator('[data-estimativa]')).toContainText('troca equilibrada');
    await dialog.getByRole('button', { name: 'Enviar proposta' }).click();

    const ask = second.page.getByRole('button', { name: 'Ver proposta recebida' });
    if (format === 'celular') await ask.click();
    await second.confirm('Aceitar');
    for (const { page } of seats) {
      await expect(page.locator('[data-acontecimento]')).toContainText('Negócio fechado com');
      await expect(page.locator('[data-acontecimento]')).toContainText('completou Belém');
    }
    // O grupo está completo: o conselho vira um botão.
    await expect(advice).toContainText('Belém está completo');
    await first.page.getByRole('button', { name: /^Construir em / }).click();
    await first.page.getByRole('button', { name: /^Construir casa/ }).click();
    await expect(first.page.locator('[data-acontecimento]')).toContainText('Você construiu uma casa em');
  });
}

test('"Equilibrar" acerta o dinheiro quando a pessoa muda o que está na mesa', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({ properties: { barra: { owner: first.name }, urca: { owner: second.name } } });
  await first.button('Negociar').click();
  const dialog = first.page.getByRole('dialog', { name: 'Negociar' });
  await expect(dialog.getByRole('button', { name: /^Equilibrar/ })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: /Barra/ }).check();
  await expect(dialog.getByRole('button', { name: /^Equilibrar/ })).toContainText(`${second.name} paga`);
  await dialog.getByRole('checkbox', { name: /Urca/ }).check();
  await expect(dialog.getByRole('button', { name: /^Equilibrar/ })).toContainText('você paga');
  await dialog.getByRole('button', { name: /^Equilibrar/ }).click();
  await expect(dialog.locator('[data-estimativa]')).toContainText('troca equilibrada');
  await expect(dialog.getByRole('button', { name: /^Equilibrar/ })).toHaveCount(0);
});

test('na mesa que deixa construir onde se para, cada parada vale uma casa, sem o grupo', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.chooseRule('Também onde parar'));
  const [first, second] = [seats[0]!, seats[1]!];
  await expect(second.page.getByRole('button', { name: /Partida personalizada/ })).toBeVisible();
  await arrange({ properties: { pelourinho: { owner: first.name }, barra: { owner: first.name } } });
  await first.space('barra').click();
  const deed = first.page.getByRole('dialog', { name: 'Barra' });
  await expect(deed.getByText('Complete o grupo de cor ou pare neste terreno para construir.')).toBeVisible();
  await deed.getByRole('button', { name: 'Fechar' }).click();

  await first.roll(2, 3);
  await expect(first.page.locator('[data-conselho]')).toContainText('Você parou em Pelourinho');
  await first.page.getByRole('button', { name: 'Construir em Pelourinho' }).click();
  const build = first.page.getByRole('dialog', { name: 'Pelourinho' }).getByRole('button', { name: /^Construir casa/ });
  await build.click();
  await expect(second.space('pelourinho')).toHaveAccessibleName(/1 casa/);
  await expect(build).toBeDisabled();
});

test('com prêmio na Praça Livre, o imposto fica nela até alguém parar', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.chooseRule('Com prêmio'));
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({ players: { [first.name]: { position: 35 }, [second.name]: { position: 17 } } });
  await expect(second.space('praca-livre')).toHaveAccessibleName(/sem prêmio por enquanto/);
  await first.roll(1, 2);
  await expect(second.space('praca-livre')).toHaveAccessibleName(/prêmio 120\smil/);
  await first.endTurn();
  await second.roll(1, 2);
  await expect(second.page.locator('[data-acontecimento]')).toContainText('Você recebeu o prêmio da Praça Livre');
  await second.expectCash(second.name, '1.620.000');
  await expect(first.space('praca-livre')).toHaveAccessibleName(/sem prêmio por enquanto/);
});

test('na festa o aluguel dobra, a mesa mostra onde ela está, e ela muda de lugar', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [{}, devices['Galaxy S9+']], (host) => host.chooseRule('Com festa'));
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({
    festival: { groupId: 'salvador', turnsLeft: 1 },
    players: { [first.name]: { position: 2 } },
    properties: { pelourinho: { owner: second.name } },
  });
  for (const { page } of [first, second]) {
    await expect(page.locator('[data-casa="pelourinho"]')).toHaveAccessibleName(/em festa, aluguel em dobro/);
    await expect(page.locator('[data-casa="umarizal"]')).not.toHaveAccessibleName(/festa/);
  }
  await first.space('pelourinho').click();
  const deed = first.page.getByRole('dialog', { name: 'Pelourinho' });
  await expect(deed.getByText('Em festa só até o fim deste turno: aluguel em dobro, CR$ 18.000.')).toBeVisible();
  await deed.getByRole('button', { name: 'Fechar' }).click();

  await first.roll(1, 2);
  await expect(first.page.locator('[data-acontecimento]')).toContainText('em dobro pela festa');
  await second.expectCash(second.name, '1.518.000');
  await first.endTurn();
  await expect(second.page.locator('[data-acontecimento]')).toContainText('Aluguel em dobro nesses bairros por 4 turnos');
  await expect(second.page.locator('[data-casa="pelourinho"]')).not.toHaveAccessibleName(/festa/);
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
