import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { LOST_CLICK, Robot, expectAllAgree, official, seeded } from './robot';
import { Player, closeAll, restartServer, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const NAMES = ['Ana', 'Bia', 'Caio', 'Duda'];
const CHECK_EVERY = 12;
/** Entre uma jogada e outra passam no máximo poucos segundos, mesmo com quatro janelas em um computador só. */
const STALLED_MS = 30_000;
/**
 * Sem relógio, duas pessoas ricas podem chegar a um impasse que não acaba nunca. Aqui a mesa faz o que gente faria:
 * concorda em encerrar e conta a fortuna.
 */
const ENOUGH_TURNS = 360;

/**
 * Do lobby à vitória, só com cliques, com dados sorteados pelo servidor. No caminho acontecem os
 * problemas de uma noite de jogo: alguém atualiza a página, alguém fecha o navegador e volta, o
 * servidor reinicia. A cada conferência todas as janelas precisam bater com o banco.
 */
test('partida completa com quatro participantes, do início à vitória', async ({ browser }) => {
  test.setTimeout(90 * 60_000);
  const errors: string[] = [];
  const watch = (player: Player): void => {
    player.page.on('pageerror', (error) => errors.push(`${player.name}: ${error.message}`));
  };
  const reduced = { reducedMotion: 'reduce' } as const;
  // Com festa, a escolha da Praça Livre também passa por uma partida inteira.
  const table = await startTable(browser, NAMES, [{}, reduced, reduced, reduced], (host) => host.chooseRule('Com festa'));
  const players = [...table.players];
  players.forEach(watch);
  const random = seeded(20_261);
  const robots = players.map((player) => new Robot(player, random, 0.45));
  const totals: Record<string, number> = {};
  const note = (what: string): void => void (totals[what] = (totals[what] ?? 0) + 1);

  const closeAndReturn = async (index: number): Promise<void> => {
    const { name, page } = players[index]!;
    const context = page.context();
    await page.close();
    const next = new Player(name, await context.newPage());
    await next.page.goto(`/#/sala/${table.code}`);
    await next.page.getByRole('button', { name: `Voltar como ${name}` }).click();
    watch(next);
    players[index] = next;
    const { actions } = robots[index]!;
    robots[index] = new Robot(next, random, 0.45);
    Object.assign(robots[index]!.actions, actions);
  };

  /** Todos ainda em jogo concordam, cada um na própria tela. */
  const agreeToEnd = async (state: Awaited<ReturnType<typeof official>>['state']): Promise<void> => {
    const [proposer, ...others] = players.filter(({ name }) => Object.values(state.players).some((player) => player.name === name && player.status === 'ACTIVE'));
    for (const { page } of [proposer!, ...others]) while ((await page.locator('dialog[open]').count()) > 0) await page.keyboard.press('Escape');
    await proposer!.fromMenu('Encerrar por acordo');
    await proposer!.button('Propor à mesa').click();
    for (const player of others) await player.confirm('Concordar');
    note('fim por acordo');
  };

  let nextCheck = CHECK_EVERY;
  let lastEvent = { seq: 0, at: Date.now() };
  let trouble = 0;
  for (;;) {
    const acted = await Promise.all(robots.map((robot) => robot.step()));
    if (!acted.some(Boolean)) await players[0]!.page.waitForTimeout(60);
    const { state } = await official(table.code);
    if (state.phase === 'GAME_OVER') break;
    // Sem isto, uma tela em que os cliques não surtem efeito passaria: um dia o acaso destrava a partida.
    if (state.eventSeq !== lastEvent.seq) lastEvent = { seq: state.eventSeq, at: Date.now() };
    expect(Date.now() - lastEvent.at, `mesa parada no turno ${state.turn}, em ${state.phase}`).toBeLessThan(STALLED_MS);
    if (state.turn >= ENOUGH_TURNS) {
      await expectAllAgree(table.code, players);
      await agreeToEnd(state);
      break;
    }
    if (state.turn < nextCheck) continue;

    nextCheck = state.turn + CHECK_EVERY;
    await expectAllAgree(table.code, players);
    note('conferências');
    const victim = Math.floor(random() * players.length);
    if (trouble % 3 === 0) {
      await players[victim]!.page.reload();
      note('páginas atualizadas');
    } else if (trouble % 3 === 1) {
      await closeAndReturn(victim);
      note('navegadores fechados e reabertos');
    } else {
      await restartServer();
      note('reinícios do servidor');
    }
    trouble += 1;
    lastEvent.at = Date.now();
    for (const { page } of players) {
      await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('alert')).toBeHidden({ timeout: 20_000 });
    }
    console.log(`turno ${state.turn}: ${JSON.stringify(totals)}`);
  }

  await expect.poll(async () => (await official(table.code)).state.phase).toBe('GAME_OVER');
  const { state, problems } = await official(table.code);
  expect(problems).toEqual([]);
  const winner = state.players[state.result!.winnerId]!.name;
  for (const { name, page } of players) {
    const headline = name === winner ? 'Você venceu!' : `${winner} venceu!`;
    await expect(page.getByRole('heading', { name: headline })).toBeVisible({ timeout: 40_000 });
  }
  expect(errors).toEqual([]);

  const clicks: Record<string, number> = {};
  for (const robot of robots) {
    for (const [what, count] of Object.entries(robot.actions)) clicks[what] = (clicks[what] ?? 0) + count;
  }
  const summary = { vencedor: winner, turnos: state.turn, eventos: state.eventSeq, ...totals, cliques: clicks };
  writeFileSync(test.info().outputPath('resumo.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));

  // Uma mesa que anda sem o robô conseguir usar as telas também chega ao fim, e não prova nada.
  const total = Object.values(clicks).reduce((sum, count) => sum + count, 0);
  expect(clicks[LOST_CLICK] ?? 0, 'cliques perdidos').toBeLessThan(total * 0.05);
  expect(clicks['construção'] ?? 0, 'casas, para cada vez que a lista de construir abriu').toBeGreaterThanOrEqual(clicks['construir pelo fim do turno'] ?? 0);
});
