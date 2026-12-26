import { devices, expect, test } from '@playwright/test';
import { arrangeTable, closeAll, openLobby, startTable, Player } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const propose = async (player: Player): Promise<void> => {
  await player.fromMenu('Encerrar por acordo');
  const dialog = player.page.getByRole('dialog', { name: 'Propor o fim da partida?' });
  await expect(dialog).toContainText(/Você está em \dº de 3, com CR\$/);
  await dialog.getByRole('button', { name: 'Propor à mesa' }).click();
};
/** O segundo toque confirma, e um clique duplo acidental não conta. */
const agree = async (player: Player): Promise<void> => {
  await player.button('Concordar').click();
  await player.page.waitForTimeout(400);
  await player.button('Confirmar?').click();
};

test('encerrar por acordo: basta um querer continuar; com todos de acordo, vence quem tem mais', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia', 'Caio'], [{}, {}, devices['Galaxy S9+']]);
  const [ana, bia, caio] = table.players as [Player, Player, Player];
  await table.arrange({ properties: { urca: { owner: 'Bia' } } });

  await propose(ana);
  await expect(bia.page.getByText('Ana propõe encerrar a partida')).toBeVisible();
  await bia.page.screenshot({ path: test.info().outputPath('proposta.png') });
  await expect(ana.page.getByText(/^Para encerrar a partida, falta a resposta de (Bia e Caio|Caio e Bia)\.$/)).toBeVisible();
  await agree(bia);
  await expect(ana.page.getByText('falta a resposta de Caio.')).toBeVisible();
  // No celular a proposta fica acima da decisão, e abre em uma janela.
  await caio.button('Encerrar a partida? Responder').click();
  await caio.page.screenshot({ path: test.info().outputPath('proposta-celular.png') });
  await caio.button('Continuar jogando').click();
  await expect(caio.page.getByRole('dialog')).toHaveCount(0);
  await ana.expectHistory('Caio prefere continuar jogando.');
  await ana.button('Menu').click();
  await expect(ana.button('Encerrar por acordo')).toBeDisabled();
  await expect(ana.button('Encerrar por acordo')).toHaveAccessibleDescription(/^A mesa acabou de decidir continuar/);
  await ana.button('Fechar').click();

  // Uma volta depois, dá para propor de novo.
  for (const seat of table.seats) {
    await seat.roll(4, 6);
    await seat.endTurn();
  }
  await propose(bia);
  await agree(ana);
  await caio.button('Encerrar a partida? Responder').click();
  await agree(caio);
  for (const { page } of [ana, caio]) await expect(page.getByRole('heading', { name: 'Bia venceu!' })).toBeVisible();
  await expect(bia.page.getByText(/A mesa decidiu encerrar, e a fortuna foi contada/)).toBeVisible();
  await expect(bia.page.getByRole('row', { name: /1º Bia/ })).toContainText('CR$ 1.860.000');
  // Uma medalha para cada pessoa, inclusive para quem perdeu.
  for (const name of ['Ana', 'Bia', 'Caio']) await expect(bia.page.locator(`[data-medalha="${name}"]`)).toBeVisible();
});

test('a pergunta some se outra pessoa propõe antes, e não volta sozinha', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia']);
  const [ana, bia] = table.players as [Player, Player];
  await ana.fromMenu('Encerrar por acordo');
  const dialog = ana.page.getByRole('dialog', { name: 'Propor o fim da partida?' });
  await expect(dialog).toBeVisible();
  await bia.fromMenu('Encerrar por acordo');
  await bia.button('Propor à mesa').click();
  await expect(dialog).toHaveCount(0);
  await ana.button('Continuar jogando').click();
  await ana.button('Menu').click();
  await expect(ana.button('Encerrar por acordo')).toBeDisabled();
  await expect(ana.button('Encerrar por acordo')).toHaveAccessibleDescription(/^A mesa acabou de decidir continuar/);
  await ana.button('Fechar').click();
  await expect(dialog).toHaveCount(0);
});

test('contra bots, quem decide é a pessoa', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Seu apelido').fill('Ana');
  await page.getByRole('button', { name: 'Jogar contra bots' }).click();
  await new Player('Ana', page).fromMenu('Encerrar por acordo');
  await page.getByRole('button', { name: 'Propor à mesa' }).click();
  await expect(page.getByRole('dialog', { name: 'Fim de partida' })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/A mesa decidiu encerrar/)).toBeVisible();
});

test('quem faliu e só vê bots encerra na hora e vê quem venceu', async ({ browser }) => {
  const { code, players } = await openLobby(browser, ['Ana'], [devices['Galaxy S9+']]);
  const ana = players[0]!;
  for (let i = 0; i < 2; i++) await ana.button('Adicionar um bot').click();
  const [first, second] = await ana.page.locator('[data-participante]').evaluateAll((seats) => seats.slice(1).map((seat) => seat.getAttribute('data-participante')!));
  await ana.button('Iniciar partida').click();
  await expect(ana.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await arrangeTable(code, players, {
    order: ['Ana', first!, second!],
    properties: { pelourinho: { owner: first!, level: 5 }, 'rio-vermelho': { owner: first!, level: 5 }, barra: { owner: first!, level: 5 } },
    players: { Ana: { cash: 1_000, position: 0 } },
  });
  await ana.roll(2, 3);
  await ana.button('Declarar falência').click();
  await ana.page.getByRole('dialog').getByRole('button', { name: 'Declarar falência' }).click();
  const notice = ana.page.getByRole('dialog', { name: 'Você faliu' });
  await expect(notice).toContainText('Só restam bots em jogo.');
  await notice.getByRole('button', { name: 'Voltar à mesa' }).click();
  await ana.page.screenshot({ path: test.info().outputPath('so-bots.png') });
  await ana.button('Encerrar e ver o resultado').click();
  await ana.page.waitForTimeout(400);
  await ana.button('Confirmar?').click();
  await expect(ana.page.getByRole('dialog', { name: 'Fim de partida' })).toBeVisible({ timeout: 25_000 });
  // No celular a janela é mais alta que a tela: ela abre em quem venceu, e não nos botões do fim.
  const winner = ana.page.getByRole('heading', { name: `${first} venceu!` });
  await expect(winner).toBeInViewport();
  await expect(winner).toBeFocused();
});

test('a partida entra em "Minhas partidas" uma vez só, com as conquistas, e dá para apagar', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [{}, devices['Galaxy S9+']]);
  const [ana, bia] = table.players as [Player, Player];
  await table.arrange({ properties: { urca: { owner: 'Ana' } } });
  await ana.fromMenu('Encerrar por acordo');
  await ana.button('Propor à mesa').click();
  await bia.button('Encerrar a partida? Responder').click();
  await agree(bia);

  const fresh = ana.page.locator('[data-conquistas-novas]');
  await expect(fresh).toContainText('Primeira vitória');
  await expect(bia.page.getByRole('dialog', { name: 'Fim de partida' })).toBeVisible();
  await expect(bia.page.locator('[data-conquistas-novas]')).toHaveCount(0);
  // Recarregar a tela de fim não soma outra partida.
  await ana.page.reload();
  await expect(fresh).toContainText('Primeira vitória');

  for (const player of [ana, bia]) {
    await player.page.goto('/');
    await player.button('Minhas partidas').click();
    const record = player.page.getByRole('dialog', { name: 'Minhas partidas' });
    await expect(record.getByRole('listitem').filter({ hasText: / de 2/ })).toHaveCount(1);
    await expect(record.locator('[data-conquista="primeira-vitoria"]').getByRole('img')).toHaveAccessibleName(player === ana ? 'Conquistada' : 'Falta');
    await player.confirm('Apagar do aparelho');
    await expect(record).toBeHidden();
    await expect(player.button('Minhas partidas')).toHaveCount(0);
  }
});
