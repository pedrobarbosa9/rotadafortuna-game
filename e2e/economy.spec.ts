import { expect, test } from '@playwright/test';
import { official } from './robot';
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

const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };
const GROUP = ['pelourinho', 'rio-vermelho', 'barra'];

/**
 * A janela muda de altura quando a construção entra, e os botões se deslocam debaixo do cursor parado.
 * O clique seguinte já caiu em "Vender tudo do grupo", que com o mouse vendia na hora.
 */
for (const [device, options] of [['mouse', {}], ['dedo', PHONE]] as const) {
  for (const [what, before] of [['a primeira casa', [0, 0, 0]], ['a casa que faltava', [0, 1, 1]], ['o hotel', [4, 4, 4]]] as const) {
    test(`com o ${device}, insistir no mesmo ponto depois de construir ${what} nunca vende`, async ({ browser }) => {
      const { code, seats, arrange } = await startTable(browser, ['Ana', 'Bia'], [options, options]);
      const first = seats[0]!;
      await arrange({
        players: { [first.name]: { position: 0 } },
        properties: Object.fromEntries(GROUP.map((id, i) => [id, { owner: first.name, level: before[i]! }])),
      });
      await first.space('pelourinho').click();
      const { x, y, width, height } = (await first.page.getByRole('dialog').getByRole('button', { name: /^Construir/ }).boundingBox())!;
      for (let click = 0; click < 5; click++) {
        await first.page.mouse.click(x + width / 2, y + height / 2);
        // Mais que a animação e que a trava contra clique duplo: cada clique já encontra os botões liberados.
        await first.page.waitForTimeout(900);
        // Na hora, sem esperar: o pedido de confirmação some sozinho e o teste não o veria.
        expect(await first.button('Confirmar?').count(), 'uma venda foi parar debaixo do cursor').toBe(0);
      }
      const { state } = await official(code);
      const built = GROUP.map((id, i) => state.properties[id]!.level - before[i]!);
      expect(built[0]).toBeGreaterThanOrEqual(1);
      expect(Math.min(...built)).toBeGreaterThanOrEqual(0);
      const spent = built.reduce((sum, levels) => sum + levels, 0) * 60_000;
      expect(Object.values(state.players).find(({ name }) => name === first.name)!.cash).toBe(1_500_000 - spent);
    });
  }
}

test('hipotecar e vender pedem confirmação também com o mouse', async ({ browser }) => {
  const { seats, arrange } = await startTable(browser, ['Ana', 'Bia']);
  const first = seats[0]!;
  await arrange({ players: { [first.name]: { position: 0 } }, properties: { batel: { owner: first.name } } });
  await first.space('batel').click();

  // Um clique duplo por engano só arma o botão.
  await first.button(/^Hipotecar/).dblclick();
  await expect(first.button('Confirmar?')).toBeVisible();
  await first.expectCash(first.name, '1.500.000');
  await first.page.waitForTimeout(400);
  await first.button('Confirmar?').click();
  await first.expectCash(first.name, '1.650.000');

  // Resgatar e hipotecar ocupam o mesmo lugar: insistir no resgate não pode hipotecar de novo.
  await first.button(/^Resgatar hipoteca/).click();
  await first.expectCash(first.name, '1.470.000');
  await first.button(/^Hipotecar/).click();
  await expect(first.button('Confirmar?')).toBeVisible();
  await first.expectCash(first.name, '1.470.000');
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

  await first.confirm('Aceitar');
  for (const viewer of [first, second]) {
    await viewer.expectCash(first.name, '1.700.000');
    await viewer.expectCash(second.name, '1.282.000');
    await expect(viewer.space('urca')).toHaveAccessibleName(new RegExp(`pertence a ${second.name}, hipotecada`));
  }
});

test('leiloa o título recusado quando a mesa escolhe esse modo', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [], (host) => host.chooseRule('Com leilão'));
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
  await expect(first.button('Resolver por mim')).toHaveCount(0);
  await first.button(/Hipotecar Batel/).click();
  await first.page.waitForTimeout(400);
  await first.button('Confirmar?').click();
  await first.expectCash(first.name, '170.000');
  await first.button('Declarar falência').click();
  await first.page.getByRole('dialog').getByRole('button', { name: 'Declarar falência' }).click();

  await expect(second.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
  await expect(first.page.getByRole('heading', { name: `${second.name} venceu!` })).toBeVisible();
  await expect(first.page.getByRole('dialog', { name: 'Fim de partida' })).toContainText('Faliu');

  await players[0]!.button('Nova partida com a mesma mesa').click();
  for (const { page } of players) await expect(page.locator('[data-participante]')).toHaveCount(2);
});
