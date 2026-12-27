import { expect, test } from '@playwright/test';
import { Player, closeAll, openLobby, restartServer, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

test('lobby sincroniza peça, confirmação e regras entre as telas', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana', 'Bia']);
  const [ana, bia] = [players[0]!, players[1]!];

  await bia.button('Tucano').click();
  await expect(ana.button('Tucano, escolhido por Bia')).toBeDisabled();
  await bia.button('Estou pronto').click();
  await expect(ana.page.getByText('Todo mundo pronto.')).toBeVisible();

  await ana.chooseRule('Com leilão');
  await expect(bia.page.locator('[data-resumo-regras]').getByText('com leilão')).toBeVisible();
  await expect(bia.button('Estou pronto')).toBeVisible();
  await expect(bia.button('Continua livre')).toHaveCount(0);
});

test('iniciar com alguém sem confirmar pede um segundo clique, e com todos prontos não', async ({ browser }) => {
  const { players } = await openLobby(browser, ['Ana', 'Bia']);
  const [ana, bia] = [players[0]!, players[1]!];
  await ana.button('Iniciar partida').click();
  await expect(ana.button('Confirmar?')).toBeVisible();
  // Quem estava escolhendo confirma nesse meio-tempo: volta a bastar um clique.
  await bia.button('Estou pronto').click();
  await expect(ana.page.getByText('Todo mundo pronto.')).toBeVisible();
  await ana.button('Iniciar partida').click();
  for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
});

for (const [name, cash, rest] of [
  ['Clássica', 'CR$ 1.500.000', 'sem leilão · até restar um'],
  ['Rápida', 'CR$ 1.000.000', 'com leilão · 30 min'],
  ['Maratona', 'CR$ 2.000.000', 'sem leilão · 2 h'],
] as const) {
  test(`criar a sala já com as regras: ${name}`, async ({ browser }) => {
    const host = new Player('Ana', await (await browser.newContext()).newPage());
    await host.page.goto('/');
    await host.page.getByLabel('Seu apelido').fill('Ana');
    await host.button(name).click();
    await host.button('Criar partida').click();
    const summary = host.page.locator('[data-resumo-regras]');
    await expect(summary).toContainText(`Partida ${name.toLowerCase()} · ${cash} para começar`);
    await expect(summary).toContainText(rest);
    // O convite mostra a mesma linha a quem ainda não entrou.
    const code = (await host.page.locator('[data-codigo]').getAttribute('data-codigo'))!;
    const guest = new Player('Bia', await (await browser.newContext()).newPage());
    await guest.page.goto(`/#/sala/${code}`);
    await expect(guest.page.getByText(rest)).toBeVisible();
    await guest.page.getByLabel('Seu apelido').fill('Bia');
    await guest.button('Entrar em partida').click();
    await host.confirm('Iniciar partida');
    for (const { page } of [host, guest]) await expect(page.locator('[data-jogador]').first()).toContainText(cash);
    await guest.button('Menu').click();
    await expect(guest.button(`Partida ${name.toLowerCase()}. Ver as regras`)).toBeVisible();
  });
}

test('personalizar parte do conjunto escolhido, diz o que mudou e desmarca quem estava pronto', async ({ browser }) => {
  const host = new Player('Ana', await (await browser.newContext()).newPage());
  await host.page.goto('/');
  await host.page.getByLabel('Seu apelido').fill('Ana');
  await host.button('Rápida').click();
  await host.button('Personalizar').click();
  const dialog = host.page.getByRole('dialog', { name: 'Regras da partida' });
  await dialog.getByRole('group', { name: 'Praça Livre' }).getByRole('button', { name: 'Com festa' }).click();
  await expect(dialog.getByText('Partida personalizada · CR$ 1.000.000')).toBeVisible();
  await host.button('Usar estas regras').click();
  await host.button('Criar partida').click();
  const fact = (page: Player['page'], rule: string) => page.locator(`[data-regra="${rule}"]`);
  await expect(fact(host.page, 'Praça Livre')).toContainText('Na Clássica: Só descanso');

  const code = (await host.page.locator('[data-codigo]').getAttribute('data-codigo'))!;
  const guest = new Player('Bia', await (await browser.newContext()).newPage());
  await guest.page.goto(`/#/sala/${code}`);
  await guest.page.getByLabel('Seu apelido').fill('Bia');
  await guest.button('Entrar em partida').click();
  await guest.button('Estou pronto').click();
  await expect(host.page.getByText('Todo mundo pronto.')).toBeVisible();
  await host.page.getByText('Personalizar', { exact: true }).click();
  await host.page.getByRole('group', { name: 'Salário por volta' }).getByRole('button', { name: '200 mil' }).click();
  await expect(fact(guest.page, 'Salário por volta')).toContainText('200 mil');
  await expect(guest.button('Estou pronto')).toBeVisible();
  // Quem não é anfitrião lê tudo, e não vê botão que não funciona.
  await expect(guest.page.getByText('Personalizar', { exact: true })).toHaveCount(0);
  await expect(guest.button('Clássica')).toHaveCount(0);
  await guest.page.getByText('Os outros valores').click();
  await expect(fact(guest.page, 'Onde construir')).toContainText('Grupo completo');
});

test('as regras abrem no lobby e no meio da partida, com os valores da mesa', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia'], [], async (host) => {
    await host.button('Ver regras').click();
    await host.page.getByText('O que é hipotecar?').click();
    await expect(host.page.getByRole('dialog')).toContainText('O banco adianta 50% do preço');
    await host.button('Fechar').click();
  });
  const first = seats[0]!;
  await first.fromMenu(/Ver as regras/);
  await expect(first.page.getByRole('dialog', { name: 'Como jogar' })).toContainText('CR$ 1.500.000');
  await first.page.keyboard.press('Escape');
  // A mesa continua do jeito que estava.
  await expect(first.button('Lançar dados')).toBeEnabled();
});

test('entra pelo link, vê a mesa antes e é recusado quando não há vaga', async ({ browser }) => {
  const { code, players } = await openLobby(browser, ['Ana', 'Bia']);
  await players[0]!.button('2').click();

  const context = await browser.newContext();
  const visitor = new Player('Caio', await context.newPage());
  await visitor.page.goto(`/#/sala/${code}`);
  await expect(visitor.page.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
  await expect(visitor.page.getByText('A mesa está completa.')).toBeVisible();

  await visitor.page.goto('/#/sala/ZZZZZZ');
  await expect(visitor.page.getByText('Não encontramos uma sala com esse código.')).toBeVisible();
});

test('o convite leva o código depois do "#", que não sai do navegador, e os links antigos ainda abrem', async ({ browser }) => {
  const { code, players } = await openLobby(browser, ['Ana']);
  const host = players[0]!.page;
  const { origin } = new URL(host.url());
  expect(host.url()).toBe(`${origin}/#/sala/${code}`);
  // O WebKit e o Firefox não têm essas permissões; o convite é o mesmo em todos.
  await host.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await players[0]!.button('Copiar convite').click();
  await expect.poll(() => host.evaluate(() => navigator.clipboard.readText())).toContain(`Código ${code}: ${origin}/#/sala/${code}`);

  const visitor = await (await browser.newContext()).newPage();
  const requested: string[] = [];
  visitor.on('request', (request) => requested.push(`${request.url()} ${request.headers().referer ?? ''}`));
  await visitor.goto(`/#/sala/${code}`);
  await expect(visitor.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
  expect(requested.length).toBeGreaterThan(2);
  expect(requested.filter((line) => line.includes(code))).toEqual([]);

  // Um convite de antes desta mudança, colado em alguma conversa.
  const late = await (await browser.newContext()).newPage();
  await late.goto(`/sala/${code.toLowerCase()}`);
  await expect(late.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
  expect(late.url()).toBe(`${origin}/#/sala/${code}`);
  await late.goBack().catch(() => null);
  expect(late.url()).not.toContain(`/sala/${code.toLowerCase()}`);
});

test('sala com senha: criar, errar, acertar, trocar no lobby e tirar', async ({ browser }) => {
  const host = new Player('Ana', await (await browser.newContext()).newPage());
  await host.page.goto('/');
  await host.page.getByLabel('Seu apelido').fill('Ana');
  await host.page.getByLabel('Exigir senha para entrar').check();
  await host.button('Criar partida').click();
  // Marcou a opção e não escolheu nada: a sala não nasce aberta por engano.
  await expect(host.page.getByText('Escolha uma senha com pelo menos 4 caracteres')).toBeVisible();
  const chosen = host.page.getByLabel('Senha da sala', { exact: true });
  await expect(chosen).toHaveAttribute('type', 'password');
  await chosen.fill('mar aberto');
  await host.button('Criar partida').click();
  await expect(host.page.getByText('Sala com senha')).toBeVisible();
  const code = (await host.page.locator('[data-codigo]').getAttribute('data-codigo'))!;

  // Pelo código, na página inicial: a pessoa é levada ao campo da senha, sem saber quem está na mesa.
  const guest = new Player('Bia', await (await browser.newContext()).newPage());
  await guest.page.goto('/');
  await guest.page.getByLabel('Seu apelido').fill('Bia');
  await guest.page.getByLabel('Recebeu um convite?').fill(code);
  await guest.button('Entrar em partida').click();
  await expect(guest.page.getByRole('heading', { name: 'Sala com senha' })).toBeVisible();
  await expect(guest.page.getByText('Ana', { exact: true })).toHaveCount(0);
  const typed = guest.page.getByLabel('Senha da sala', { exact: true });
  await expect(typed).toHaveAttribute('autocomplete', 'current-password');
  await guest.page.getByLabel('Seu apelido').fill('Bia');
  await typed.fill('mar fechado');
  await guest.button('Entrar em partida').click();
  await expect(guest.page.getByText('Senha incorreta.')).toBeVisible();
  // O campo volta selecionado: basta digitar por cima.
  await expect(typed).toBeFocused();
  await guest.page.keyboard.type('mar aberto');
  await guest.button('Entrar em partida').click();
  await expect(host.page.locator('[data-participante="Bia"]')).toBeVisible();
  await expect(guest.button('Trocar senha')).toHaveCount(0);

  await host.button('Trocar senha').click();
  await host.page.getByLabel('Senha nova').fill('serra acima');
  await host.button('Guardar senha').click();
  await expect(host.button('Trocar senha')).toBeVisible();
  const late = new Player('Caio', await (await browser.newContext()).newPage());
  await late.page.goto(`/#/sala/${code}`);
  await late.page.getByLabel('Seu apelido').fill('Caio');
  await late.page.getByLabel('Senha da sala', { exact: true }).fill('mar aberto');
  await late.button('Entrar em partida').click();
  await expect(late.page.getByText('Senha incorreta.')).toBeVisible();
  await expect(guest.page.locator('[data-participante="Bia"]')).toBeVisible();

  await host.button('Tirar senha').click();
  await expect(guest.page.getByText('Quem entrar também precisa da senha.')).toHaveCount(0);
  await late.page.reload();
  await expect(late.page.getByRole('heading', { name: 'Mesa de Ana' })).toBeVisible();
  await late.page.getByLabel('Seu apelido').fill('Caio');
  await late.button('Entrar em partida').click();
  await expect(host.page.locator('[data-participante="Caio"]')).toBeVisible();
});

test('seis jogadores iniciam juntos e veem todos na mesa', async ({ browser }) => {
  const { players } = await startTable(browser, ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi']);
  for (const { page } of players) {
    await expect(page.locator('[data-peao]')).toHaveCount(6);
    await expect(page.locator('[data-jogador]')).toHaveCount(6);
  }
});

test('quem fecha o navegador pode voltar, e quem some pode ser removido', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];

  const context = first.page.context();
  await first.page.close();
  await expect(second.page.getByText(`${first.name} está sem conexão`)).toBeVisible();

  const returned = new Player(first.name, await context.newPage());
  await returned.page.goto(`/#/sala/${code}`);
  await returned.button(`Voltar como ${first.name}`).click();
  await expect(returned.button('Lançar dados')).toBeVisible();
  // Voltou logo: o cartão dela já mostrou a queda e a volta, e um aviso escrito por cima da mesa seria demais.
  await expect(second.page.locator(`[data-jogador="${first.name}"]`).getByLabel('Sem conexão')).toHaveCount(0);
  await expect(second.page.getByText(/voltou para a partida|O lugar fica guardado/)).toHaveCount(0);

  await returned.page.close();
  // Um clique só não elimina ninguém: a pergunta some sozinha, e a pessoa continua na partida.
  await second.button(`Seguir sem ${first.name}`).click({ timeout: 15_000 });
  await expect(second.button('Confirmar?')).toBeVisible();
  await expect(second.button(`Seguir sem ${first.name}`)).toBeVisible({ timeout: 10_000 });
  await second.confirm(`Seguir sem ${first.name}`);
  await expect(second.page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible();
});

test('a partida sobrevive ao reinício do servidor', async ({ browser }) => {
  const { seats } = await startTable(browser, ['Ana', 'Bia']);
  const [first, second] = [seats[0]!, seats[1]!];
  await first.roll(3, 4);
  await first.button('Comprar').click();
  await expect(first.button('Encerrar turno')).toBeVisible();

  await restartServer();

  await expect(first.page.getByRole('alert')).toBeHidden({ timeout: 15_000 });
  await first.endTurn();
  await second.roll(3, 4);
  await second.expectCash(first.name, '1.390.000');
});

test('abrir a mesma sessão em outra aba assume o lugar', async ({ browser }) => {
  const { code, seats } = await startTable(browser, ['Ana', 'Bia']);
  const first = seats[0]!;
  const tab = new Player(first.name, await first.page.context().newPage());
  await tab.page.goto(`/#/sala/${code}`);
  await tab.button(`Voltar como ${first.name}`).click();
  await expect(first.page.getByText('Sua partida está aberta em outro lugar')).toBeVisible();
  await expect(tab.button('Lançar dados')).toBeEnabled();
});
