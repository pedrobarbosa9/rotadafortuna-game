import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { CONTROL_PORT } from './ports';

const control = `http://127.0.0.1:${CONTROL_PORT}`;

/** Define as faces das próximas rolagens do servidor de testes. */
export async function nextDice(...faces: number[]): Promise<void> {
  await fetch(`${control}/dados?faces=${faces.join(',')}`);
}

/** Avisos fora da tela que o servidor teria mandado, na ordem. */
export async function sentNotices(): Promise<{ endpoint: string; kind: string }[]> {
  return (await fetch(`${control}/avisos`)).json() as Promise<{ endpoint: string; kind: string }[]>;
}

export async function restartServer(): Promise<void> {
  await fetch(`${control}/reiniciar`);
}

/** Muda quanto a mesa espera por quem está parado. O servidor religa, como em `restartServer`. */
export async function setIdleGrace(ms: number): Promise<void> {
  await fetch(`${control}/espera?ms=${ms}`);
}

/** Para `addInitScript`: com os cookies bloqueados, só de ler o armazenamento o navegador lança um erro. */
export const blockStorage = (): void => {
  for (const key of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, key, {
      get: () => {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
  }
};

interface Scenario {
  /** A ordem de jogada, por apelido. A primeira pessoa passa a ser a da vez. */
  order?: string[];
  players?: Record<string, { cash?: number; position?: number; jailed?: boolean }>;
  properties?: Record<string, { owner: string; level?: number; mortgaged?: boolean }>;
  nextCard?: string;
  festival?: { groupId: string; turnsLeft: number };
  turnMs?: number;
  clockMs?: number;
}

/** Um jogador e sua janela, em um contexto isolado como se fosse outro aparelho. */
export class Player {
  constructor(
    readonly name: string,
    readonly page: Page,
  ) {}

  button(name: string | RegExp) {
    return this.page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
  }

  async roll(first: number, second: number): Promise<void> {
    await nextDice(first, second);
    await this.button('Lançar dados').click();
  }

  /** Dois cliques, com o intervalo de quem leu o "Confirmar?". */
  async confirm(name: string): Promise<void> {
    await this.button(name).click({ timeout: 15_000 });
    await this.page.waitForTimeout(400);
    await this.button('Confirmar?').click();
  }

  /** No lobby, muda uma regra da mesa. Fora o conjunto e a duração, elas ficam recolhidas. */
  async chooseRule(option: string): Promise<void> {
    const choice = this.button(option).first();
    if (!(await choice.isVisible())) await this.page.getByText('Personalizar', { exact: true }).click();
    await choice.click();
  }

  /** Regras, preferências, fim por acordo e saída moram no menu da mesa, no computador e no celular. */
  async fromMenu(name: string | RegExp): Promise<void> {
    await this.button('Menu').click();
    await this.button(name).click();
  }

  async abandon(): Promise<void> {
    await this.fromMenu('Abandonar');
    await this.page.getByRole('dialog', { name: 'Abandonar a partida?' }).getByRole('button', { name: 'Abandonar', exact: true }).click();
  }

  async endTurn(): Promise<void> {
    await this.button('Encerrar turno').click();
  }

  async expectCash(name: string, formatted: string): Promise<void> {
    await expect(this.page.locator(`[data-saldo="${name}"]`)).toHaveText(`CR$ ${formatted}`);
  }

  async expectPosition(name: string, position: number): Promise<void> {
    await expect(this.page.locator(`[data-peao="${name}"]`)).toHaveAttribute('data-posicao', String(position));
  }

  space(id: string) {
    return this.page.locator(`[data-casa="${id}"]`);
  }

  async expectHistory(text: string | RegExp): Promise<void> {
    await expect(this.page.getByRole('list', { name: 'Histórico da partida' }).getByText(text).last()).toBeVisible();
  }
}

export interface Table {
  code: string;
  players: Player[];
  /** Na ordem de jogada sorteada pelo servidor. */
  seats: Player[];
  arrange(scenario: Scenario): Promise<void>;
}

export async function openLobby(
  browser: Browser,
  names: string[],
  options: BrowserContextOptions[] = [],
): Promise<{ code: string; players: Player[] }> {
  const players: Player[] = [];
  let code = '';
  for (const [index, name] of names.entries()) {
    const context = await browser.newContext(options[index]);
    const player = new Player(name, await context.newPage());
    players.push(player);
    await player.page.goto('/');
    await player.page.getByLabel('Seu apelido').fill(name);
    if (index === 0) {
      await player.button('Criar partida').click();
      code = (await player.page.locator('[data-codigo]').getAttribute('data-codigo'))!;
    } else {
      await player.page.getByLabel('Recebeu um convite?').fill(code);
      await player.button('Entrar em partida').click();
    }
    await expect(player.page.locator(`[data-participante="${name}"]`)).toBeVisible();
  }
  return { code, players };
}

/** Monta uma situação na partida em andamento. */
export async function arrangeTable(code: string, players: Player[], scenario: Scenario): Promise<void> {
  const response = await fetch(`${control}/cenario`, {
    method: 'POST',
    body: JSON.stringify({ code, ...scenario }),
  });
  if (!response.ok) throw new Error(await response.text());
  // O servidor religa; cada janela cai e recupera a própria sessão sozinha.
  for (const { page } of players) {
    await expect(page.getByRole('alert')).toBeHidden({ timeout: 15_000 });
    for (const [name, { position }] of Object.entries(scenario.players ?? {})) {
      if (position === undefined) continue;
      await expect(page.locator(`[data-peao="${name}"]`)).toHaveAttribute('data-posicao', String(position), {
        timeout: 15_000,
      });
    }
  }
}

export async function startTable(
  browser: Browser,
  names: string[],
  options: BrowserContextOptions[] = [],
  beforeStart?: (host: Player) => Promise<void>,
): Promise<Table> {
  const { code, players } = await openLobby(browser, names, options);
  const host = players[0]!;
  await beforeStart?.(host);
  await host.confirm('Iniciar partida');
  for (const { page } of players) await expect(page.getByRole('region', { name: 'Tabuleiro' })).toBeVisible();

  const order = await host.page
    .locator('[data-jogador]')
    .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-jogador')));
  const seats = order.map((name) => players.find((player) => player.name === name)!);

  return {
    code,
    players,
    seats,
    arrange: (scenario) => arrangeTable(code, players, scenario),
  };
}

/** Fecha todas as janelas e joga fora os dados combinados que sobraram: eles sairiam no teste seguinte, ao acaso. */
export async function closeAll(browser: Browser): Promise<void> {
  await Promise.all(browser.contexts().map((context) => context.close()));
  await fetch(`${control}/dados/limpar`);
}
