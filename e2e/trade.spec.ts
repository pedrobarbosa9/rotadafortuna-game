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
  await caio.button('Aceitar').click();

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
