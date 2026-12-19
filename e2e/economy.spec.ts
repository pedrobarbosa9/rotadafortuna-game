import { expect, test } from '@playwright/test';
import { closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

test('constrói por igual até o hotel e cobra o aluguel dele', async ({ browser }) => {
  const { players, seats, arrange } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({
    players: { [first.name]: { position: 0 } },
    properties: { 'cidade-velha': { owner: first.name, level: 4 }, umarizal: { owner: first.name, level: 4 } },
  });

  await first.space('umarizal').click();
  await first.button(/Construir hotel/).click();
  await expect(first.button(/Vender hotel/)).toBeVisible();
  await first.button('Fechar').click();
  for (const viewer of players) await expect(viewer.space('umarizal')).toHaveAccessibleName(/1 hotel/);

  await first.roll(6, 4);
  await first.endTurn();
  await second.roll(1, 2);
  await first.expectCash(second.name, '1.160.000');
});

test('negocia título por dinheiro fora da vez', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({ properties: { urca: { owner: first.name, mortgaged: true } } });

  await second.space('urca').click();
  await second.button(`Negociar com ${first.name}`).click();
  const dialog = second.page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByLabel(/Dinheiro, em mil/).first().fill('200');
  await expect(dialog.getByRole('button', { name: 'Enviar proposta' })).toBeDisabled();
  await dialog.getByLabel(/Sei que vou receber título hipotecado/).check();
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click();

  await first.button('Aceitar').click();
  for (const viewer of [first, second]) {
    await viewer.expectCash(first.name, '1.700.000');
    await viewer.expectCash(second.name, '1.282.000');
    await expect(viewer.space('urca')).toHaveAccessibleName(new RegExp(`pertence a ${second.name}, hipotecada`));
  }
});

test('leiloa o título recusado quando a mesa escolhe esse modo', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.button('Com leilão').click());
  const [first, second] = [seats[0]!, seats[1]!];
  await first.roll(3, 4);
  await first.button('Mandar a leilão').click();
  await second.page.getByLabel('Outro valor, em mil').fill('75');
  await second.button('Dar lance').click();
  await first.button('Sair do leilão').click();
  await first.expectCash(second.name, '1.425.000');
  await expect(first.button('Encerrar turno')).toBeVisible();
});

test('sai da detenção pela fiança', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia']);
  const first = seats[0]!;
  await arrange({ players: { [first.name]: { position: 10, jailed: true } } });
  await first.button('Pagar CR$ 50.000').click();
  await first.roll(6, 4);
  await first.expectPosition(first.name, 20);
  await first.expectCash(first.name, '1.450.000');
});

test('da dívida à falência, à vitória e a uma nova partida', async ({ browser }) => {
  const { players, seats, arrange } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await arrange({
    players: { [first.name]: { cash: 20_000, position: 0 } },
    properties: {
      pelourinho: { owner: second.name, level: 5 },
      'rio-vermelho': { owner: second.name, level: 5 },
      barra: { owner: second.name, level: 5 },
      batel: { owner: first.name },
    },
  });

  await first.roll(3, 4);
  await expect(first.page.getByRole('heading', { name: 'Você deve CR$ 500.000' })).toBeVisible();
  await expect(first.button('Pagar dívida')).toBeDisabled();
  await first.button(/Hipotecar Batel/).click();
  await first.expectCash(first.name, '170.000');
  await first.button('Declarar falência').click();
  await first.page.getByRole('dialog').getByRole('button', { name: 'Declarar falência' }).click();

  await expect(second.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
  await expect(first.page.getByRole('heading', { name: `${second.name} venceu!` })).toBeVisible();
  await expect(first.page.getByRole('dialog', { name: 'Fim de partida' })).toContainText('Faliu');

  await players[0]!.button('Nova partida com a mesma mesa').click();
  for (const { page } of players) await expect(page.locator('[data-participante]')).toHaveCount(2);
});
