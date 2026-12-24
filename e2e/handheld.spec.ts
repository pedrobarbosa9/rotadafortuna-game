import { expect, test, type Page } from '@playwright/test';
import { closeAll, startTable } from './support';

test.afterEach(({ browser }) => closeAll(browser));

const PHONE = { viewport: { width: 384, height: 780 }, hasTouch: true, isMobile: true };

interface Spied {
  held: number;
  asked: number;
  buzzes: number[][];
}

/** Anota o que a página pede ao aparelho, no lugar do aparelho. */
async function spyOnDevice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spied = { held: 0, asked: 0, buzzes: [] as number[][] };
    Object.assign(window, { spied });
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: () => {
          spied.asked += 1;
          spied.held += 1;
          const lock = {
            released: false,
            release: () => {
              if (!lock.released) spied.held -= 1;
              lock.released = true;
              return Promise.resolve();
            },
          };
          Object.assign(window, { lock });
          return Promise.resolve(lock);
        },
      },
    });
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern: number[]) => {
        spied.buzzes.push(pattern);
        return true;
      },
    });
  });
}

const spied = (page: Page): Promise<Spied> => page.evaluate(() => (window as unknown as { spied: Spied }).spied);
const held = (page: Page) => expect.poll(async () => (await spied(page)).held);

test('no celular, a tela fica acesa durante a partida, e só durante ela', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [PHONE, PHONE], async (host) => {
    await spyOnDevice(host.page);
    await host.page.reload();
    await expect(host.page.locator('[data-codigo]')).toBeVisible();
    await held(host.page).toBe(0);
  });
  const [ana, bia] = [table.players[0]!, table.players[1]!];
  await held(ana.page).toBe(1);

  // O sistema solta quando a página sai da frente. Na volta ela pede de novo.
  await ana.page.evaluate(() => {
    void (window as unknown as { lock: WakeLockSentinel }).lock.release();
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await held(ana.page).toBe(1);

  // Desligar nas preferências vale na hora.
  await ana.button('Sala').click();
  await ana.button('Preferências').click();
  const toggle = ana.page.getByRole('switch', { name: 'Manter a tela acesa' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await held(ana.page).toBe(0);
  await toggle.click();
  await held(ana.page).toBe(1);
  await ana.page.keyboard.press('Escape');
  await ana.page.keyboard.press('Escape');

  await bia.button('Sala').click();
  await bia.abandon();
  await expect(ana.page.getByRole('dialog', { name: 'Fim de partida' })).toBeVisible();
  await held(ana.page).toBe(0);
  // Um pedido por necessidade, e não um a cada acontecimento.
  expect((await spied(ana.page)).asked).toBe(3);
});

test('o celular vibra quando chega a vez, uma vez só, e não com a opção desligada', async ({ browser }) => {
  const table = await startTable(browser, ['Ana', 'Bia'], [PHONE, PHONE]);
  const [first, second] = [table.seats[0]!, table.seats[1]!];
  await spyOnDevice(second.page);
  await second.page.reload();
  await expect(second.page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();
  await first.roll(3, 4);
  await first.button('Comprar').click();
  expect((await spied(second.page)).buzzes).toEqual([]);
  await first.endTurn();
  await expect(second.button('Lançar dados')).toBeVisible();
  await expect.poll(async () => (await spied(second.page)).buzzes).toEqual([[90]]);
  await second.roll(1, 2);
  await second.button('Comprar').click();
  expect((await spied(second.page)).buzzes).toHaveLength(1);

  await second.button('Sala').click();
  await second.button('Preferências').click();
  await second.page.getByRole('switch', { name: 'Vibrar' }).click();
  await second.page.keyboard.press('Escape');
  await second.page.keyboard.press('Escape');
  await second.endTurn();
  await first.roll(1, 1);
  await first.button('Comprar').click();
  await first.roll(1, 2);
  await first.endTurn();
  await expect(second.button('Lançar dados')).toBeVisible();
  expect((await spied(second.page)).buzzes).toHaveLength(1);
});

test('no computador, nenhuma das duas opções aparece', async ({ page }) => {
  await spyOnDevice(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Preferências' }).click();
  await expect(page.getByRole('switch', { name: 'Som' })).toBeVisible();
  for (const name of ['Vibrar', 'Manter a tela acesa']) await expect(page.getByRole('switch', { name })).toHaveCount(0);
});
