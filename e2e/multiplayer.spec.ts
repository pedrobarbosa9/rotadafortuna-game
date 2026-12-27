import { expect, test } from '@playwright/test';
import { Robot, expectAllAgree, official, seeded } from './robot';
import { closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const NAMES = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi'];
const ROUNDS = 3;

for (const count of [2, 3, 4, 5, 6]) {
  test(`${count} navegadores independentes jogam ${ROUNDS} rodadas e veem sempre o mesmo`, async ({ browser }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    const table = await startTable(
      browser,
      NAMES.slice(0, count),
      [],
      async (host) => {
        // Metade das mesas usa o modo com leilão, em que todos agem ao mesmo tempo.
        if (count % 2 === 1) await host.chooseRule('Com leilão');
        // Cada regra opcional em uma mesa, para as telas delas também passarem por jogadas ao acaso.
        if (count === 3) await host.chooseRule('Também onde parar');
        if (count === 4) await host.chooseRule('Qualquer terreno seu');
        if (count >= 4) await host.chooseRule('Com festa');
        if (count >= 5) await host.chooseRule('2 para cada');
      },
    );
    for (const { page, name } of table.players) {
      page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));
      page.on('console', (message) => message.type() === 'error' && errors.push(`${name}: ${message.text()}`));
    }
    const random = seeded(count * 7 + 1);
    const robots = table.players.map((player) => new Robot(player, random));

    // A cada rodada a mesa para e confere: todas as janelas iguais entre si e ao que foi gravado.
    for (let nextCheck = count, turn = 1; turn <= count * ROUNDS; ) {
      await Promise.all(robots.map((robot) => robot.step()));
      const { state } = await official(table.code);
      if (state.phase === 'GAME_OVER') break;
      turn = state.turn;
      if (turn > nextCheck) {
        await expectAllAgree(table.code, table.players);
        nextCheck = turn + count;
      }
    }
    await expectAllAgree(table.code, table.players);
    // Uma carta pode mandar alguém para a detenção logo no primeiro turno: tentar uma dupla também é jogar.
    for (const { actions, player } of robots) {
      expect((actions.dados ?? 0) + (actions.tentativa ?? 0), player.name).toBeGreaterThanOrEqual(ROUNDS - 1);
    }
    expect(errors).toEqual([]);
  });
}
