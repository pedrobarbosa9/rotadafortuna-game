import { expect, type Locator, type Page } from '@playwright/test';
import { LANDS, landsOfGroup } from '@rota/game-engine';
import type { GameState } from '@rota/shared';
import { CONTROL_PORT } from './ports';
import type { Player } from './support';

/**
 * Joga pela interface, como uma pessoa: lê o que está na tela e clica. Não chama funções do jogo
 * nem fala com o servidor. Os dados são sorteados de verdade.
 */

/** Textos dos botões visíveis e habilitados, na ordem da página. Uma janela aberta esconde o resto. */
async function buttons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    const root = dialogs.at(-1) ?? document.body;
    return [...root.querySelectorAll('button')]
      .filter((button) => !button.disabled && button.checkVisibility())
      .map((button) => (button.getAttribute('aria-label') ?? button.innerText).replace(/\s+/g, ' ').trim());
  });
}

const digits = (text: string): number => Number(text.replace(/\D/g, ''));

export interface Screen {
  saldos: Record<string, string>;
  posicoes: Record<string, string>;
  titulos: Record<string, string>;
}

/** O que a janela mostra agora: saldos, posições e quantos títulos cada pessoa tem. */
export async function readScreen(page: Page): Promise<Screen> {
  return page.evaluate(() => {
    const collect = (selector: string, key: string, read: (element: Element) => string): Record<string, string> =>
      Object.fromEntries(
        [...document.querySelectorAll(selector)].map((element) => [element.getAttribute(key)!, read(element)]).sort(),
      );
    return {
      saldos: collect('[data-saldo]', 'data-saldo', (element) => element.textContent ?? ''),
      posicoes: collect('[data-peao]', 'data-peao', (element) => element.getAttribute('data-posicao') ?? ''),
      titulos: collect('[data-jogador]', 'data-jogador', (element) =>
        // O texto do cartão inteiro grudaria o saldo no número de títulos.
        [...element.querySelectorAll('span')].map((item) => item.textContent ?? '').find((text) => /^\d+ títulos?$/.test(text)) ?? '',
      ),
    };
  });
}

export async function official(code: string): Promise<{ state: GameState; problems: string[] }> {
  const response = await fetch(`http://127.0.0.1:${CONTROL_PORT}/oficial?code=${code}`);
  return (await response.json()) as { state: GameState; problems: string[] };
}

/** Todas as janelas mostram o mesmo, e o mesmo que o banco tem gravado. */
export async function expectAllAgree(code: string, players: Player[]): Promise<void> {
  await expect(async () => {
    const { state, problems } = await official(code);
    expect(problems).toEqual([]);
    const money = new Intl.NumberFormat('pt-BR');
    const status = { BANKRUPT: 'Faliu', ABANDONED: 'Saiu da partida' } as const;
    const seats = Object.values(state.players);
    const active = seats.filter((player) => player.status === 'ACTIVE');
    const owned = (id: string): number => Object.values(state.properties).filter((item) => item.ownerId === id).length;
    const expected: Screen = {
      saldos: Object.fromEntries(
        seats
          .map((player): [string, string] => [
            player.name,
            player.status === 'ACTIVE' ? `CR$ ${money.format(player.cash)}` : status[player.status],
          ])
          .sort(),
      ),
      posicoes: Object.fromEntries(active.map((player): [string, string] => [player.name, String(player.position)]).sort()),
      titulos: Object.fromEntries(
        seats
          .map((player): [string, string] => {
            const count = owned(player.id);
            return [player.name, player.status === 'ACTIVE' ? (count === 1 ? '1 título' : `${count} títulos`) : ''];
          })
          .sort(),
      ),
    };
    for (const { page } of players) {
      const screen = await readScreen(page);
      screen.saldos = Object.fromEntries(
        Object.entries(screen.saldos).map(([name, text]) => [name, text.replaceAll('\u00a0', ' ')]),
      );
      // A faixa de jogadores do celular não mostra a contagem de títulos.
      const isStrip = Object.values(screen.titulos).every((text) => text === '');
      expect(screen).toEqual(isStrip ? { ...expected, titulos: screen.titulos } : expected);
    }
  }).toPass({ timeout: 25_000, intervals: [100, 200, 400] });
}

export const LOST_CLICK = 'clique perdido';

export class Robot {
  readonly actions: Record<string, number> = {};
  private builtThisTurn = 0;
  private checkedGroups = false;

  constructor(
    readonly player: Player,
    private readonly random: () => number,
    /** Chance de propor um negócio antes de encerrar o turno. */
    private readonly sociability = 0.15,
  ) {}

  private async click(name: string | RegExp, kind: string): Promise<true> {
    // A janela de cima pode ter um botão com o mesmo nome de um da mesa: "Construir" é os dois.
    const dialog = this.player.page.locator('dialog[open]').last();
    const inDialog = dialog.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
    const button = (await inDialog.count()) > 0 ? inDialog : this.player.button(name);
    // Só os habilitados, como em `buttons`: o primeiro terreno da lista pode estar esperando os vizinhos.
    await button.and(this.player.page.locator('button:enabled')).first().click({ timeout: 4_000 });
    this.actions[kind] = (this.actions[kind] ?? 0) + 1;
    return true;
  }

  /** Faz uma coisa, se houver algo a fazer nesta janela. */
  async step(): Promise<boolean> {
    try {
      return await this.decide();
    } catch (error) {
      // O botão pode sumir entre ler e clicar, porque outra pessoa agiu. Uma pessoa também olharia de novo.
      if (!/Timeout|detached|intercepts/.test(String(error))) throw error;
      // Um ou outro é normal. Contados, porque muitos querem dizer que o robô não sabe usar uma tela.
      this.actions[LOST_CLICK] = (this.actions[LOST_CLICK] ?? 0) + 1;
      return false;
    }
  }

  private async decide(): Promise<boolean> {
    const { page } = this.player;
    const available = await buttons(page);
    const has = (name: string): boolean => available.includes(name);
    const find = (pattern: RegExp): string | undefined => available.find((name) => pattern.test(name));

    if (has('Entendi') || find(/Continuar$/)) return this.click(/Entendi|Continuar$/, 'carta');
    if (has('Voltar à mesa')) return this.click('Voltar à mesa', 'aviso');
    if (has('Declarar falência') && has('Continuar tentando')) {
      await page.getByRole('dialog').getByRole('button', { name: 'Declarar falência' }).click();
      this.actions.falência = 1;
      return true;
    }
    if (has('Resolver e pagar')) return this.click('Resolver e pagar', 'dívida resolvida pelo jogo');
    if (has('Confirmar?')) {
      await page.waitForTimeout(400);
      return this.click('Confirmar?', 'confirmação');
    }
    if (find(/^Ver (proposta|\d+ propostas) recebida/)) return this.click(/^Ver (proposta|\d+ propostas) recebida/, 'abrir proposta');
    if (has('Aceitar')) return this.random() < 0.6 ? this.click('Aceitar', 'aceite') : this.click('Recusar', 'recusa');

    if (find(/^Construir (casa|hotel)/) && this.builtThisTurn < 3) {
      this.builtThisTurn += 1;
      return this.click(/^Construir (casa|hotel)/, 'construção');
    }
    if (has('Resgatar') && has('Todos') && this.builtThisTurn < 3) {
      // Gestão móvel: uma aba por tarefa, e um botão por título.
      this.builtThisTurn += 1;
      if (find(/^(Casa|Hotel) em /)) {
        await this.click(/^(Casa|Hotel) em /, 'construção');
        // A lista trava enquanto a casa sobe. Se nada mais puder ser construído, segue adiante.
        const next = page.locator('dialog[open] button:enabled').filter({ hasText: /^(Casa|Hotel) em / });
        await page.waitForTimeout(100);
        await next.first().waitFor({ timeout: 2_500 }).catch(() => undefined);
        return true;
      }
      return this.click('Construir', 'aba de construir');
    }
    if (has('Fechar')) return this.click('Fechar', 'fechar');

    // A Praça Livre com festa: um título ao acaso ou, às vezes, nenhum.
    const skipParty = find(/^(Agora não|Deixar onde está)$/);
    if (skipParty) {
      const places = page.locator('[data-festa]:enabled');
      const count = await places.count();
      if (count === 0 || this.random() < 0.2) return this.click(skipParty, 'festa deixada para depois');
      await places.nth(Math.floor(this.random() * count)).click({ timeout: 4_000 });
      this.actions.festa = (this.actions.festa ?? 0) + 1;
      return true;
    }

    if (has('Lançar dados')) {
      this.builtThisTurn = 0;
      this.checkedGroups = false;
      return this.click('Lançar dados', 'dados');
    }
    if (has('Tentar uma dupla')) {
      const bail = find(/^Pagar CR\$/);
      return bail && this.random() < 0.4 ? this.click(/^Pagar CR\$/, 'fiança') : this.click('Tentar uma dupla', 'tentativa');
    }
    if (has('Usar carta')) return this.click('Usar carta', 'carta de saída');
    if (find(/^Pagar CR\$/)) return this.click(/^Pagar CR\$/, 'fiança');

    if (has('Comprar')) return this.click('Comprar', 'compra');
    if (has('Recusar')) return this.click('Recusar', 'recusa de compra');
    if (has('Mandar a leilão')) return this.click('Mandar a leilão', 'leilão');
    if (has('Sair do leilão')) {
      const bid = available.find((name) => /^(CR\$ )?[\d.,]+ (mil|mi)/.test(name));
      return bid && this.random() < 0.55 ? this.click(bid, 'lance') : this.click('Sair do leilão', 'saída do leilão');
    }

    // Um dos dois caminhos, ao acaso: deixar por conta do jogo ou vender um por um.
    if (has('Resolver por mim') && this.random() < 0.5) return this.click('Resolver por mim', 'pedir para o jogo resolver');
    if (has('Pagar dívida')) return this.click('Pagar dívida', 'dívida');
    const funding = find(/^(Hipotecar|Vender) .*\+ CR\$/);
    if (funding) return this.click(/^(Hipotecar|Vender) .*\+/, 'levantar dinheiro');
    if (has('Declarar falência')) return this.click('Declarar falência', 'pedido de falência');

    if (has('Encerrar turno')) {
      if (!this.checkedGroups) {
        this.checkedGroups = true;
        if (await this.openCompleteGroup()) return true;
        if (this.random() < this.sociability && (await this.proposeTrade())) return true;
      }
      this.checkedGroups = false;
      return this.click('Encerrar turno', 'fim de turno');
    }
    return false;
  }

  /** Abre um terreno de grupo completo, o menos construído, para construir nele. */
  private async openCompleteGroup(): Promise<boolean> {
    const { page, name } = this.player;
    const cash = digits(await page.locator(`[data-saldo="${name}"]`).innerText());
    if (cash < 350_000) return false;
    const direct = this.player.button('Construir');
    if (await direct.isVisible()) {
      await direct.click({ timeout: 4_000 });
      this.actions['construir pelo fim do turno'] = (this.actions['construir pelo fim do turno'] ?? 0) + 1;
      return true;
    }
    const manage = this.player.button('Administrar');
    if (await manage.isVisible()) {
      await manage.click({ timeout: 4_000 });
      this.actions['abrir gestão'] = (this.actions['abrir gestão'] ?? 0) + 1;
      return true;
    }
    const group = page.locator('li').filter({ has: page.getByText('Grupo completo', { exact: true }) }).last();
    if (!(await group.isVisible())) return false;
    const rows = group.locator('ul button');
    await rows.nth(Math.floor(this.random() * (await rows.count()))).click({ timeout: 4_000 });
    this.actions['abrir título'] = (this.actions['abrir título'] ?? 0) + 1;
    return true;
  }

  /** Oferece dinheiro pelo terreno que falta para completar um grupo, se alguém da mesa o tiver. */
  private async bidForMissingLand(dialog: Locator): Promise<boolean> {
    const own = await dialog.getByRole('group', { name: 'Você entrega' }).locator('li').allInnerTexts();
    const isMine = (name: string): boolean => own.some((text) => text.startsWith(name));
    const wanted = LANDS.filter(
      (land) => !isMine(land.name) && landsOfGroup(land.groupId).every((item) => item === land || isMine(item.name)),
    );
    if (wanted.length === 0) return false;
    const partners = await dialog.getByRole('group', { name: 'Com quem negociar' }).getByRole('button').all();
    for (const partner of partners.length > 0 ? partners : [null]) {
      await partner?.click({ timeout: 2_000 });
      for (const land of wanted) {
        const option = dialog.getByRole('checkbox', { name: new RegExp(land.name), disabled: false });
        if (!(await option.isVisible())) continue;
        await option.check({ timeout: 2_000 });
        await dialog.getByRole('spinbutton').first().pressSequentially(String((land.price * 1.5) / 1_000));
        const aware = dialog.getByRole('checkbox', { name: /Sei que vou receber/ });
        if (await aware.isVisible()) await aware.check();
        return true;
      }
    }
    return false;
  }

  /** Tenta completar um grupo; se não der, troca um título próprio por dinheiro. */
  private async proposeTrade(): Promise<boolean> {
    const { page } = this.player;
    await page.getByRole('button', { name: 'Negociar' }).first().click({ timeout: 4_000 });
    const dialog = page.getByRole('dialog', { name: 'Negociar' });
    const own = dialog.getByRole('group', { name: 'Você entrega' });
    const option = own.getByRole('checkbox', { disabled: false }).first();
    const send = dialog.getByRole('button', { name: 'Enviar proposta' });
    const sides = dialog.getByRole('group', { name: 'Lado da proposta' }).getByRole('button');
    const isBidding = await this.bidForMissingLand(dialog);
    if (isBidding || (await option.isVisible())) {
      if (!isBidding) {
        await option.check();
        // Em tela estreita aparece um lado por vez.
        if (await sides.first().isVisible()) await sides.last().click();
        await dialog.getByRole('spinbutton').last().pressSequentially('120');
      }
      if (await send.isEnabled()) {
        await send.click();
        await expect(dialog).toBeHidden();
        this.actions.proposta = (this.actions.proposta ?? 0) + 1;
        return true;
      }
    }
    await dialog.getByRole('button', { name: 'Voltar' }).click();
    return true;
  }
}

/** Sorteio reproduzível para as escolhas do robô; os dados do jogo continuam sendo do servidor. */
export function seeded(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 48_271) % 2_147_483_647;
    return value / 2_147_483_647;
  };
}
