import { devices, expect, test, type Browser } from '@playwright/test';
import { closeAll, nextDice, openLobby, setIdleGrace, startTable, type Player, type Table } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const timed = (host: Player): Promise<void> => host.page.getByText('30 min', { exact: true }).click();
const auction = (host: Player): Promise<void> => host.chooseRule('Com leilão');

test('o anfitrião tira alguém do lobby em dois cliques, e a pessoa fica sabendo', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana', 'Bia', 'Caio']);
  const [ana, bia, caio] = [players[0]!, players[1]!, players[2]!];
  await expect(bia.page.getByRole('button', { name: /^Remover/ })).toHaveCount(0);
  await expect(ana.page.locator('[data-participante="Ana"]').getByRole('button')).toHaveCount(0);

  const seat = ana.page.locator('[data-participante="Bia"]');
  await seat.getByRole('button', { name: 'Remover Bia' }).click();
  await expect(bia.page.locator('[data-codigo]')).toBeVisible();
  await ana.page.waitForTimeout(400);
  await seat.getByRole('button', { name: 'Confirmar?' }).click();

  await expect(ana.page.locator('[data-participante="Bia"]')).toHaveCount(0);
  await expect(caio.page.locator('[data-participante="Bia"]')).toHaveCount(0);
  await expect(bia.page.getByRole('alert').getByText('O anfitrião tirou você desta sala.')).toBeVisible();
  await expect(bia.page.getByRole('button', { name: /Voltar como/ })).toHaveCount(0);
  // Não há contas: com o código, a pessoa entra como qualquer outra.
  await bia.button('Entrar em partida').click();
  await expect(ana.page.locator('[data-participante="Bia"]')).toBeVisible();
  await expect(bia.page.getByRole('alert')).toHaveCount(0);
});

test('sem relógio: quem está parado é avisado, e a mesa pode seguir sem a pessoa', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio']);
  const [a, b, c] = [table.seats[0]!, table.seats[1]!, table.seats[2]!];
  try {
    await setIdleGrace(6_000);
    for (const { page } of table.players) await expect(page.getByRole('alert')).toBeHidden({ timeout: 15_000 });
    await expect(a.page.getByRole('timer').getByText(/em \d s a mesa poderá seguir sem você/)).toBeVisible();
    await expect(b.page.getByRole('button', { name: `Seguir sem ${a.name}` })).toHaveCount(0);
    // Jogar recomeça a contagem.
    await a.roll(4, 6);
    await expect(a.button('Encerrar turno')).toBeVisible();
    await expect(b.page.getByText(`${a.name} está sem agir`)).toBeVisible({ timeout: 10_000 });
    await expect(a.page.getByText('A mesa já pode seguir sem você')).toBeVisible();
    await b.confirm(`Seguir sem ${a.name}`);

    await expect(a.page.getByRole('alert').getByText('A mesa seguiu sem você')).toBeVisible();
    await expect(b.button('Lançar dados')).toBeVisible();
    await c.expectHistory(`${a.name} deixou a partida.`);
  } finally {
    await setIdleGrace(180_000);
  }
});

/** O jogador da vez com \`ms\` de prazo sobrando. */
async function timedTable(browser: Browser, ms: number, names = ['Ana', 'Bia']): Promise<Table> {
  const table = await startTable(browser, names, [], timed);
  await table.arrange({ turnMs: ms });
  return table;
}

test('com relógio: o prazo aparece no fim, e o jogo conclui o turno sozinho', async ({ browser }) => {
  const table = await timedTable(browser, 9_000);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await expect(a.page.getByRole('timer').getByText(/Decida em \d+ s, ou o jogo conclui o seu turno/)).toBeVisible();
  await expect(b.page.getByRole('timer').getByText(new RegExp(`O jogo conclui o turno de ${a.name} em \\d+ s`))).toBeVisible();
  await nextDice(1, 2);
  await expect(b.button('Lançar dados')).toBeVisible({ timeout: 20_000 });
  for (const player of [a, b]) {
    await player.expectPosition(a.name, 3);
    await player.expectCash(a.name, '1.500.000');
    await player.expectHistory(`O prazo de ${a.name} acabou, e o jogo concluiu o turno.`);
    // O prazo novo é inteiro: não há o que avisar ainda.
    await expect(player.page.getByRole('timer')).toHaveCount(0);
  }
});

test('com relógio: a mesa mostra o patrimônio que vai valer, com as construções pela metade', async ({ browser }) => {
  const table = await timedTable(browser, 90_000);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  // 70 + 90 de títulos e 4 casas de 50 pela metade: 260 mil acima do outro.
  await table.arrange({ properties: { 'cidade-velha': { owner: a.name, level: 2 }, umarizal: { owner: a.name, level: 2 } } });
  await expect(a.page.getByText('CR$ 1.760.000')).toBeVisible();
  await expect(a.page.getByText('1º de 2 se o tempo acabasse agora. Construções contam por 50% do que custaram.')).toBeVisible();
  await expect(b.page.getByText('2º de 2 se o tempo acabasse agora.')).toBeVisible();
});

test('com relógio: o tempo está sempre à vista, a mesa é avisada do fim, e ele chega na hora', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [{}, devices['Galaxy S9+']], timed);
  const [desk, phone] = table.players as [Player, Player];
  // No celular o relógio fica no botão que abre o menu, onde está o resto. O nome dele não muda a cada segundo.
  const clock = phone.button('Menu').locator('[data-relogio]');
  await expect(clock).toHaveText(/^(30:00|29:\d\d)$/);
  await table.arrange({ properties: { urca: { owner: 'Bia' } }, clockMs: 304_000 });
  await expect(phone.page.getByRole('status').getByText('Faltam 5 minutos para a partida acabar. Você está em 1º de 2, com CR$ 1.860.000.')).toBeVisible({ timeout: 12_000 });
  await expect(desk.page.getByRole('status').getByText(/^Faltam 5 minutos .* 2º de 2/)).toBeVisible();
  await expect(clock).toHaveText(/^(5:00|4:5\d)$/);

  await table.arrange({ clockMs: 63_000 });
  await expect(desk.page.getByRole('status').getByText(/^Falta 1 minuto/)).toBeVisible({ timeout: 12_000 });
  await expect(desk.page.getByRole('timer').getByText(/^A partida acaba em \d+ s\.$/)).toBeVisible();
  await table.arrange({ clockMs: 2_500 });
  for (const { page } of [desk, phone]) await expect(page.getByText(/O tempo acabou e a fortuna foi contada/)).toBeVisible({ timeout: 12_000 });
});

test('leilão: quem não tem saldo é avisado e não segura a disputa', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], [], auction);
  const [a, b, c] = [table.seats[0]!, table.seats[1]!, table.seats[2]!];
  await table.arrange({ players: { [a.name]: { cash: 30_000 }, [b.name]: { cash: 45_000 } } });
  await a.roll(1, 2);
  await a.button('Mandar a leilão').click();
  const bid = async (player: Player, thousands: string): Promise<void> => {
    await player.page.getByRole('spinbutton').fill(thousands);
    await player.button('Dar lance').click();
  };
  await bid(c, '20');
  await expect(a.button('Sair do leilão')).toBeVisible();
  await bid(b, '40');
  await expect(a.page.getByText('Seu saldo não cobre o próximo lance. A disputa segue sem você.')).toBeVisible();
  await expect(a.button('Sair do leilão')).toHaveCount(0);
  // Depois deste, ninguém mais alcança: acaba na hora, sem um clique em sair.
  await bid(c, '50');
  await c.expectHistory(`${c.name} arrematou Umarizal por CR$ 50.000. O preço de tabela é CR$ 90.000.`);
  await expect(a.button('Encerrar turno')).toBeVisible({ timeout: 5_000 });
});

test('dívida: "Resolver por mim" mostra o que vai embora e faz exatamente aquilo', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({
    players: { [a.name]: { cash: 20_000, position: 35 } },
    properties: { saci: { owner: a.name }, barra: { owner: a.name }, 'cidade-velha': { owner: a.name, level: 1 }, umarizal: { owner: a.name, level: 1 } },
  });
  await a.roll(1, 2);
  // 20 em caixa. As hipotecas do Saci (80) e da Barra (70) bastam, e as casas ficam.
  await expect(a.page.getByText('Faltam CR$ 100.000.')).toBeVisible();
  await expect(a.button('Declarar falência')).toHaveCount(0);
  await a.button('Resolver por mim').click();
  const question = a.page.getByRole('dialog', { name: 'Resolver por mim?' });
  await expect(question).toContainText('O jogo hipoteca 2 títulos: Saci Mobilidade e Barra. A dívida fica paga, e sobram CR$ 50.000.');
  // Desistir não custa nada.
  await question.getByRole('button', { name: 'Quero escolher' }).click();
  await a.expectCash(a.name, '20.000');
  await a.button('Resolver por mim').click();
  await a.button('Resolver e pagar').click();
  await a.expectCash(a.name, '50.000');
  await expect(a.button('Encerrar turno')).toBeEnabled();
  for (const player of [a, b]) await expect(player.space('cidade-velha')).toHaveAccessibleName(/1 casa/);
  await b.expectHistory(`${a.name} hipotecou 2 títulos e recebeu CR$ 150.000. Saci Mobilidade e Barra.`);
});

test('negociação: os dois lados veem quem completa um grupo', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({
    properties: { 'cidade-velha': { owner: a.name }, umarizal: { owner: b.name }, urca: { owner: a.name }, 'vila-madalena': { owner: b.name } },
  });
  await a.page.getByRole('button', { name: 'Negociar' }).first().click();
  const dialog = a.page.getByRole('dialog', { name: 'Negociar' });
  await dialog.getByRole('checkbox', { name: /Umarizal/ }).check();
  await expect(dialog.getByText('Você completa o grupo Belém.')).toBeVisible();
  await dialog.getByRole('checkbox', { name: /Urca/ }).check();
  await expect(dialog.getByText(`Você completa o grupo Belém. ${b.name} completa o grupo Rio e São Paulo.`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click();
  await expect(b.page.getByText(`Você completa o grupo Rio e São Paulo. ${a.name} completa o grupo Belém.`)).toBeVisible();
});

test('no percurso do celular, o título hipotecado também diz de quem é', async ({ browser }) => {
  const phone = { viewport: { width: 390, height: 844 } };
  const table = await startTable(browser, ['Ana', 'Bia'], [phone, phone]);
  const [a, b] = [table.seats[0]!, table.seats[1]!];
  await table.arrange({ properties: { umarizal: { owner: b.name, mortgaged: true } } });
  const near = a.page.locator('[data-percurso="umarizal"]');
  await expect(near).toContainText('Hipoteca');
  await expect(near).toContainText(b.name);
});
