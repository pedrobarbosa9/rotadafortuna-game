import { expect, test } from '@playwright/test';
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
