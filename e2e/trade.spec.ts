import { devices, expect, test } from '@playwright/test';
import { closeAll, startTable, type Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const builder = (player: Player) => player.page.getByRole('dialog', { name: 'Negociar' });

test('um título que muda de mãos durante a montagem da proposta é apontado, e dá para desmarcar', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio']);
  const [ana, bia, caio] = [table.seats[0]!, table.seats[1]!, table.seats[2]!];
  await table.arrange({ properties: { barra: { owner: bia.name }, 'lago-sul': { owner: bia.name } } });
  const choose = async (player: Player, other: Player): Promise<void> => {
    await player.page.getByRole('button', { name: 'Negociar' }).first().click();
    await builder(player).getByRole('button', { name: other.name, exact: true }).click();
  };
  await choose(ana, bia);
  await builder(ana).getByRole('spinbutton').first().fill('300');
  for (const title of ['Barra', 'Lago Sul']) await builder(ana).getByRole('checkbox', { name: new RegExp(title) }).check();
  const send = builder(ana).getByRole('button', { name: 'Enviar proposta' });
  await expect(send).toBeEnabled();

  await choose(bia, caio);
  await builder(bia).getByRole('checkbox', { name: /Barra/ }).check();
  await builder(bia).getByRole('spinbutton').last().fill('100');
  await builder(bia).getByRole('button', { name: 'Enviar proposta' }).click();
  await caio.confirm('Aceitar');

  // Tirar sozinho mudaria o negócio: os 300 mil passariam a valer só pelo Lago Sul.
  const gone = builder(ana).getByRole('checkbox', { name: new RegExp(`Barra.*Não está mais com ${bia.name}`) });
  await expect(gone).toBeChecked();
  await expect(builder(ana).getByText(`Barra não pertence a ${bia.name}.`)).toBeVisible();
  await expect(send).toBeDisabled();
  // Ele sai da lista junto com a marca, então não há o que conferir nele depois.
  await gone.click();
  await expect(gone).toHaveCount(0);
  await expect(send).toBeEnabled();
});

test('um título marcado cujo grupo ganhou construções ainda pode ser desmarcado', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [owner, buyer] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({
    properties: Object.fromEntries(['cidade-velha', 'umarizal', 'lago-sul'].map((id) => [id, { owner: owner.name }])),
  });
  await buyer.page.getByRole('button', { name: 'Negociar' }).first().click();
  await builder(buyer).getByRole('spinbutton').first().fill('100');
  const chosen = builder(buyer).getByRole('checkbox', { name: /Umarizal/ });
  await chosen.check();
  await owner.space('umarizal').click();
  await owner.button(/Construir casa/).click();
  await expect(builder(buyer).getByText(/Venda as construções do grupo de Umarizal/)).toBeVisible();
  await expect(chosen).toBeEnabled();
  await chosen.uncheck();
  await expect(chosen).toBeDisabled();
});

test('um clique duplo em "Aceitar" não fecha negócio nenhum, nem o da proposta que sobe para o lugar', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio']);
  const [ana, bia, caio] = [table.seats[0]!, table.seats[1]!, table.seats[2]!];
  await table.arrange({ properties: { barra: { owner: ana.name }, urca: { owner: ana.name } } });
  const offer = async (player: Player, title: RegExp, thousands: string): Promise<void> => {
    await player.page.getByRole('button', { name: 'Negociar' }).first().click();
    await builder(player).getByRole('button', { name: ana.name, exact: true }).click();
    await builder(player).getByRole('spinbutton').first().fill(thousands);
    await builder(player).getByRole('checkbox', { name: title }).check();
    await builder(player).getByRole('button', { name: 'Enviar proposta' }).click();
  };
  await offer(bia, /Barra/, '200');
  await expect(ana.page.getByText(`${bia.name} quer negociar`)).toBeVisible();
  await offer(caio, /Urca/, '10');
  await expect(ana.page.getByText(`${caio.name} quer negociar`)).toBeVisible();

  // As duas rolam em um espaço só delas: a página não cresce, e o resto da coluna continua à vista.
  await expect(ana.page.getByRole('heading', { name: '2 propostas para você' })).toBeInViewport();
  for (const name of [/^Meus títulos/, 'Histórico']) await expect(ana.page.getByRole('heading', { name })).toBeInViewport({ ratio: 1 });
  expect(await ana.page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);

  const accept = ana.page.getByRole('button', { name: 'Aceitar' });
  await accept.first().dblclick();
  await expect(ana.button('Confirmar?')).toBeVisible();
  await ana.expectCash(ana.name, '1.500.000');
  await ana.page.waitForTimeout(400);
  // Quem confirma e clica de novo no mesmo lugar só arma a proposta seguinte.
  await ana.button('Confirmar?').dblclick();
  await ana.expectCash(ana.name, '1.700.000');
  await expect(ana.page.getByText(`${caio.name} quer negociar`)).toBeVisible();
  await ana.page.waitForTimeout(500);
  await ana.expectCash(ana.name, '1.700.000');
  await expect(ana.space('urca')).toHaveAccessibleName(new RegExp(`pertence a ${ana.name}|sua`));
});

test('quem abre a negociação do zero encontra as trocas que fecham um grupo, já com o preço da escritura', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], [{}, {}, {}]);
  const [ana, bia, caio] = [table.seats[0]!, table.seats[1]!, table.seats[2]!];
  await table.arrange({ properties: { 'cidade-velha': { owner: ana.name }, umarizal: { owner: caio.name }, pelourinho: { owner: ana.name }, barra: { owner: bia.name } } });
  await ana.page.getByRole('button', { name: 'Negociar' }).first().click();
  // Salvador tem um terreno livre: nenhuma troca o fecha.
  const shortcuts = builder(ana).getByRole('group', { name: 'Trocas que fecham um grupo seu' }).getByRole('button');
  await expect(shortcuts).toHaveCount(1);
  await shortcuts.getByText(`Umarizal, de ${caio.name}`).click();
  await expect(builder(ana).getByRole('button', { name: caio.name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(builder(ana).getByRole('checkbox', { name: /Umarizal/ })).toBeChecked();
  await expect(builder(ana).getByLabel(/^Dinheiro, em mil/).first()).toHaveValue('90');
  await expect(shortcuts).toHaveCount(0);
  await builder(ana).getByRole('button', { name: 'Enviar proposta' }).click();
  await expect(caio.page.getByText(/quer negociar/)).toBeVisible();
});

for (const [format, device] of [['computador', {}], ['celular', devices['Pixel 7']]] as const) {
  test(`a placa "Vende-se" chama a mesa para negociar, e cai quando o título muda de mãos: ${format}`, async ({ browser }) => {
    const table = await startTable(browser, ['Ana', 'Bia'], [device, device]);
    const [ana, bia] = [table.seats[0]!, table.seats[1]!];
    await table.arrange({ properties: { barra: { owner: bia.name }, urca: { owner: bia.name }, saci: { owner: ana.name } } });
    const deedOf = async (player: Player, id: string, name: string) => {
      await player.space(id).click();
      return player.page.getByRole('dialog', { name });
    };
    // Fora da vez também vale. Quem põe vê a escritura mudar; os outros, um recado e a placa no tabuleiro.
    const own = await deedOf(bia, 'barra', 'Barra');
    await own.getByRole('button', { name: 'Pôr a placa "Vende-se"' }).click();
    await expect(own.getByText(`Vende-se: ${bia.name} ouve propostas.`)).toBeVisible();
    await expect(own.getByRole('button', { name: 'Tirar a placa "Vende-se"' })).toBeVisible();
    await expect(ana.page.locator('[data-acontecimento]')).toContainText(`${bia.name} pôs Barra à venda`);
    await expect(ana.space('barra')).toHaveAccessibleName(/com a placa Vende-se/);
    await expect(ana.space('urca')).not.toHaveAccessibleName(/placa/);

    // Do recado à proposta em dois toques. O que está à venda vem primeiro na lista.
    const deed = await deedOf(ana, 'barra', 'Barra');
    await expect(deed.getByText(`Vende-se: ${bia.name} ouve propostas.`)).toBeVisible();
    await expect(deed.getByRole('button', { name: /a placa/ })).toHaveCount(0);
    await deed.getByRole('button', { name: `Negociar com ${bia.name}` }).click();
    if (format === 'celular') await builder(ana).getByRole('group', { name: 'Lado da proposta' }).getByRole('button').last().click();
    await expect(builder(ana).getByRole('checkbox', { name: /Barra.*Vende-se/ })).toBeChecked();
    await builder(ana).getByRole('button', { name: 'Enviar proposta' }).click();
    await bia.page.keyboard.press('Escape');
    if (format === 'celular') await bia.button('Ver proposta recebida').click();
    await bia.confirm('Aceitar');
    for (const { page } of [ana, bia]) await expect(page.locator('[data-casa="barra"]')).toHaveAccessibleName(new RegExp(`pertence a ${ana.name}$`));
  });
}

test('"Negociar" abre em quem tem placa, no lado do que está à venda, e diz quantas cada pessoa tem', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], [devices['Pixel 7']]);
  const [ana, , caio] = table.players as [Player, Player, Player];
  await table.arrange({ order: ['Ana', 'Bia', 'Caio'], properties: { saci: { owner: 'Ana' }, urca: { owner: 'Bia' }, barra: { owner: 'Caio' }, savassi: { owner: 'Caio' } } });
  const people = builder(ana).getByRole('group', { name: 'Com quem negociar' });
  await ana.button('Negociar').click();
  await expect(people.getByRole('button', { name: 'Bia', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await ana.page.keyboard.press('Escape');

  for (const [id, name] of [['barra', 'Barra'], ['savassi', 'Savassi']] as const) {
    await caio.space(id).click();
    await caio.page.getByRole('dialog', { name }).getByRole('button', { name: 'Pôr a placa "Vende-se"' }).click();
    await caio.page.keyboard.press('Escape');
  }
  await expect(ana.space('savassi')).toHaveAccessibleName(/com a placa Vende-se/);
  await ana.button('Negociar').click();
  await expect(people.getByRole('button', { name: 'Caio 2 à venda' })).toHaveAttribute('aria-pressed', 'true');
  // No celular só um lado aparece por vez, e o que está à venda não pode ficar no escondido.
  await expect(builder(ana).getByRole('checkbox', { name: /Savassi.*Vende-se/ })).toBeVisible();
  // Quem não tem placa continua como sempre.
  await expect(people.getByRole('button', { name: 'Bia', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('a janela de troca mostra primeiro, e diz por quê, os títulos que interessam a quem os receberia', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio']);
  const [ana] = table.players as [Player];
  await table.arrange({
    order: ['Ana', 'Bia', 'Caio'],
    properties: Object.fromEntries([
      ...['cidade-velha', 'saci', 'urca', 'savassi'].map((id) => [id, { owner: 'Ana' }]),
      ...['umarizal', 'vila-madalena', 'pampulha', 'barra'].map((id) => [id, { owner: 'Bia' }]),
      ['santa-tereza', { owner: 'Caio' }],
    ]),
  });
  await ana.page.getByRole('button', { name: 'Negociar' }).first().click();
  const side = (name: string) => builder(ana).getByRole('group', { name }).getByRole('listitem');
  await expect(side('Você entrega')).toHaveText([/Cidade Velha.*Fecha o grupo de Bia/, /Urca.*Fecha o grupo de Bia/, /Savassi.*Bia já tem 1 de 3/, /Saci Mobilidade/]);
  await expect(side('Bia entrega')).toHaveText([/Umarizal.*Fecha o seu grupo/, /Vila Madalena.*Fecha o seu grupo/, /Pampulha.*Você já tem 1 de 3/, /Barra/]);
  await expect(side('Bia entrega').last()).not.toHaveText(/grupo|já tem/);
  await ana.page.screenshot({ path: test.info().outputPath('interesse-pc.png') });
  // Pedindo Umarizal, a outra metade de Belém já não fecha nada para Bia, e desce na lista.
  await builder(ana).getByRole('checkbox', { name: /Umarizal/ }).check();
  await expect(side('Você entrega')).toHaveText([/Urca.*Fecha o grupo de Bia/, /Savassi.*Bia já tem 1 de 3/, /Cidade Velha/, /Saci Mobilidade/]);
  await expect(side('Você entrega').nth(2)).not.toHaveText(/grupo/);
  // A pessoa escolhida muda o que interessa.
  await builder(ana).getByRole('button', { name: 'Caio', exact: true }).click();
  await expect(side('Você entrega').first()).toHaveText(/Savassi.*Caio já tem 1 de 3/);
});

for (const [format, device] of [['computador', undefined], ['celular', devices['Pixel 7']]] as const) {
  test(`depois de um "não", a oferta volta pronta para melhorar: ${format}`, async ({ browser }) => {
    const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], device ? [device, device] : []);
    const [ana, bia] = table.players as [Player, Player];
    await table.arrange({ order: ['Ana', 'Bia', 'Caio'], properties: { 'cidade-velha': { owner: 'Ana' }, saci: { owner: 'Ana' }, umarizal: { owner: 'Bia' } } });
    const cash = () => builder(ana).getByRole('spinbutton').first();
    const note = builder(ana).getByText('Bia recusou esta oferta.');
    const deed = async (): Promise<void> => {
      await ana.space('umarizal').click();
      await ana.button('Negociar com Bia').click();
    };
    await deed();
    await expect(cash()).toHaveValue('90');
    await expect(note).toHaveCount(0);
    await cash().fill('130');
    await builder(ana).getByRole('checkbox', { name: /Saci/ }).check();
    await builder(ana).getByRole('button', { name: 'Enviar proposta' }).click();
    if (device) await bia.button('Ver proposta recebida').click();
    await bia.button('Recusar').click();
    await expect(ana.page.getByText('Bia recusou sua proposta').first()).toBeVisible();

    // Pela escritura, o mesmo pedido parte do que já foi oferecido, e não dos 90 mil da tabela.
    await deed();
    await expect(note).toBeVisible();
    await expect(cash()).toHaveValue('130');
    await expect(builder(ana).getByRole('checkbox', { name: /Saci/ })).toBeChecked();
    await cash().fill('200');
    await expect(note).toHaveCount(0);
    await ana.page.keyboard.press('Escape');

    // E do zero há um atalho para ela, no lugar do que sugeria a mesma troca.
    await ana.page.getByRole('button', { name: 'Negociar', exact: true }).first().click();
    await expect(builder(ana).getByRole('button', { name: 'Umarizal, de Bia' })).toHaveCount(0);
    await ana.page.waitForTimeout(500);
    await ana.page.screenshot({ path: test.info().outputPath(`recusada-${format}.png`) });
    await builder(ana).getByRole('button', { name: 'Melhorar a oferta que Bia recusou' }).click();
    await expect(cash()).toHaveValue('130');
    await cash().fill('300');
    await builder(ana).getByRole('button', { name: 'Enviar proposta' }).click();
    if (device) await bia.button('Ver proposta recebida').click();
    await bia.confirm('Aceitar');
    await expect(ana.space('umarizal')).toHaveAccessibleName(/pertence a Ana/);
  });
}
