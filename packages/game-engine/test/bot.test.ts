import { BUILD_RULES, type GameAction, type GameState, type TableRules, type TradeSide } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import {
  actingPlayerId,
  applyAction,
  createGame,
  createRuleset,
  findInvariantViolations,
  getPropertyActions,
  nextBotMove,
  plainBotMove,
  toPublicState,
  tradeEstimate,
  OfferMemory,
  PRESETS,
  type BotTable,
} from '../src';
import { TestGame, chooseBotMove, chooseRandomMove, seededRng } from '../src/testing';

const side = (cash = 0, propertyIds: string[] = [], cardIds: string[] = []): TradeSide => ({ cash, propertyIds, cardIds });
const onlyBots = (...ids: string[]): BotTable => ({ isBot: (id) => ids.includes(id) });
/** Um sorteio que sempre dá o mesmo, para a escolha não depender de sorte. */
const always = (value: number) => ({ int: () => value });

/** Propõe de `a` para o bot `b` e devolve o que ele responde. */
function answerTo(game: TestGame, offer: TradeSide, request: TradeSide, table = onlyBots('b')) {
  game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer, request, acknowledgeMortgages: true });
  return nextBotMove(toPublicState(game.state), always(1), table)!.action.type;
}

describe('valor estimado de uma troca', () => {
  const estimate = (game: TestGame, offer: TradeSide, request: TradeSide) =>
    tradeEstimate(game.state, { fromId: 'a', toId: 'b', offer, request });

  it('peças parecidas se equivalem; muito dinheiro por pouco favorece quem recebe', () => {
    const game = new TestGame().give('a', 'pelourinho').give('b', 'rio-vermelho');
    expect(estimate(game, side(0, ['pelourinho']), side(0, ['rio-vermelho'])).favors).toBeNull();
    expect(estimate(game, side(900_000), side(0, ['rio-vermelho'])).favors).toBe('b');
    expect(estimate(game, side(1_000), side(0, ['rio-vermelho'])).favors).toBe('a');
  });

  it('a peça que completa um grupo vale mais do que a mesma peça para quem não o completa', () => {
    const loose = new TestGame().give('b', 'cidade-velha');
    const completes = new TestGame().give('b', 'cidade-velha').give('a', 'umarizal');
    const price = (game: TestGame) => estimate(game, side(100_000), side(0, ['cidade-velha'])).request;
    expect(price(completes)).toBeGreaterThan(price(loose));
  });

  it('hipoteca derruba o valor, e a carta de saída vale a fiança', () => {
    const free = new TestGame().give('b', 'cidade-velha');
    const mortgaged = new TestGame().give('b', 'cidade-velha').mortgaged('cidade-velha');
    const price = (game: TestGame) => estimate(game, side(100_000), side(0, ['cidade-velha'])).request;
    expect(price(mortgaged)).toBeLessThan(price(free));

    free.holdCard('b', 'op-habeas-corpus');
    expect(estimate(free, side(100_000), side(0, [], ['op-habeas-corpus'])).request).toBe(free.state.ruleset.economy.bail);
  });

  it('conta a conta: preço, três visitas de aluguel e, para o hipotecado, o resgate e a taxa', () => {
    // Um terreno sozinho: 70 mil mais três aluguéis de 5 mil, iguais para os dois lados.
    const alone = new TestGame().give('b', 'cidade-velha');
    expect(estimate(alone, side(1), side(0, ['cidade-velha'])).request).toBe(85_000);
    // Hipotecado: menos 42 mil do resgate, em que já estão os juros, e menos 3.500 da taxa de quem recebe.
    alone.mortgaged('cidade-velha');
    expect(estimate(alone, side(1), side(0, ['cidade-velha'])).request).toBe(39_500);
    // Completa Belém para `a`: na mão dele rende também a dobra da outra peça (10 e 14 mil por visita, em vez de só 7).
    const pair = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    const forGiver = 70_000 + 3 * 5_000;
    const forTaker = 70_000 + 3 * (2 * 5_000 + 2 * 7_000 - 7_000);
    expect(estimate(pair, side(1), side(0, ['cidade-velha'])).request).toBe((forGiver + forTaker) / 2);
  });

  it('empresas rendem pelo dado médio e pelo multiplicador de quantas a pessoa terá', () => {
    const game = new TestGame().give('a', 'saci').give('b', 'boto');
    const [one, two] = game.state.ruleset.economy.companyMultipliers as [number, number];
    const forGiver = 200_000 + 3 * 7 * 3_300 * one;
    const forTaker = 200_000 + 3 * 7 * ((2_500 + 3_300) * two - 2_500 * one);
    expect(estimate(game, side(1), side(0, ['boto'])).request).toBe(Math.round((forGiver + forTaker) / 2));
  });

  it('o que a pessoa entrega na mesma troca não conta como dela', () => {
    // `a` troca uma peça de Belém pela outra: não completa grupo nenhum.
    const game = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    expect(estimate(game, side(0, ['umarizal']), side(0, ['cidade-velha']))).toEqual({ offer: 111_000, request: 85_000, favors: 'b' });
  });

  it('até 15% de diferença, os lados se equivalem', () => {
    const game = new TestGame().holdCard('b', 'op-habeas-corpus');
    const favors = (cash: number) => estimate(game, side(cash), side(0, [], ['op-habeas-corpus'])).favors;
    // A carta vale a fiança, 50 mil. O limite conta sobre o lado maior.
    expect([42_499, 42_500, 58_823, 58_824].map(favors)).toEqual(['a', null, null, 'b']);
  });
});

describe('bot', () => {
  it('não entrega dinheiro nem carta de graça: o que ele dá conta, seja o que for', () => {
    const game = () => new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    expect(answerTo(game(), side(0, ['umarizal']), side(1_200_000))).toBe('DECLINE_TRADE');
    expect(answerTo(game(), side(1_000), side(0, ['cidade-velha']))).toBe('DECLINE_TRADE');
    expect(answerTo(game(), side(900_000), side(0, ['cidade-velha']))).toBe('ACCEPT_TRADE');
  });

  it('não gasta o que o deixaria sem trocado, mesmo na peça que completa um grupo', () => {
    const answer = (cash: number) => answerTo(new TestGame().give('a', 'umarizal').give('b', 'cidade-velha').setCash('b', cash), side(0, ['umarizal']), side(50_000));
    expect(answer(260_000)).toBe('ACCEPT_TRADE');
    expect(answer(80_000)).toBe('DECLINE_TRADE');
  });

  it('não vende barato a peça que daria um grupo a quem pede, e sabe quando o dinheiro compensa', () => {
    const answer = (cash: number, players = 4) =>
      answerTo(new TestGame({ players }).give('a', 'pampulha', 'savassi').give('b', 'santa-tereza'), side(cash), side(0, ['santa-tereza']));
    expect(answer(300_000)).toBe('DECLINE_TRADE');
    expect(answer(1_400_000)).toBe('ACCEPT_TRADE');
  });

  it('na meta, espera a próxima vez em vez de construir e sair dela', () => {
    const next = (worthGoal: number) => {
      const game = new TestGame({ worthGoal }).giveGroup('a', 'belem').setCash('a', 2_000_000).place('a', 0).roll('a', 4, 6);
      expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
      return nextBotMove(game.state, seededRng(1), onlyBots('a'))!.action.type;
    };
    expect(next(10_000_000)).toBe('BUILD');
    expect(next(2_000_000)).toBe('END_TURN');
  });

  it('na meta, não troca a vitória por uma peça: nem propõe, nem aceita o que o tiraria dela', () => {
    const offered = (worthGoal: number) => {
      const game = new TestGame({ players: 3, worthGoal }).give('a', 'cidade-velha').give('b', 'umarizal').place('a', 0).roll('a', 4, 6);
      return nextBotMove(toPublicState(game.state), always(0), { ...onlyBots('a'), mayOffer: () => true })!.action.type;
    };
    expect(offered(10_000_000)).toBe('PROPOSE_TRADE');
    expect(offered(1_500_000)).toBe('END_TURN');

    // Uma peça que fecha o grupo dele, por um preço que ele pagaria em qualquer outra hora.
    const answer = (worthGoal: number) =>
      answerTo(new TestGame({ players: 3, worthGoal }).give('a', 'umarizal').give('b', 'cidade-velha'), side(0, ['umarizal']), side(150_000));
    expect(answer(10_000_000)).toBe('ACCEPT_TRADE');
    expect(answer(1_560_000)).toBe('DECLINE_TRADE');
  });

  it('ao recusar uma pessoa, diz o quanto passou longe, e a pista leva mesmo ao preço', () => {
    const reply = (cash: number, table: BotTable = onlyBots('b'), purse = 3_000_000) => {
      const game = new TestGame({ players: 3 }).give('a', 'cidade-velha').give('b', 'umarizal').setCash('a', purse);
      game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: side(cash), request: side(0, ['umarizal']), acknowledgeMortgages: true });
      const { action, remark } = nextBotMove(toPublicState(game.state), always(1), table)!;
      return remark ?? action.type;
    };
    const replies = Array.from({ length: 150 }, (_, step) => reply((step + 1) * 10_000));
    // Conforme a oferta sobe: longe, depois perto, depois sim. Nunca volta atrás.
    expect(replies.filter((item, index) => item !== replies[index - 1])).toEqual(['FAR', 'CLOSE', 'ACCEPT_TRADE']);
    const price = replies.indexOf('ACCEPT_TRADE') + 1;
    expect((replies.indexOf('CLOSE') + 1) / price).toBeCloseTo(0.8, 1);

    // Nem com tudo o que há em caixa: a mesma oferta, de quem não tem como subir.
    expect(reply(10_000, onlyBots('b'), 20_000)).toBe('NEVER');

    // Entre bots não há a quem dizer, e no lugar de uma pessoa ele não fala por ela.
    expect(reply(10_000, onlyBots('a', 'b'))).toBe('DECLINE_TRADE');
    expect(reply(10_000, { ...onlyBots('b'), isStandIn: () => true })).toBe('DECLINE_TRADE');
  });

  it('no lugar de uma pessoa, não negocia: uma troca não tem volta', () => {
    const game = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    const table = { ...onlyBots('b'), isStandIn: () => true };
    expect(answerTo(game, side(900_000), side(0, ['cidade-velha']), table)).toBe('DECLINE_TRADE');
  });

  it('pede a peça que falta uma vez, e não insiste enquanto a mesa não deixar', () => {
    const game = new TestGame().give('a', 'cidade-velha').give('b', 'umarizal').roll('a', 4, 6);
    const view = toPublicState({ ...game.state, phase: 'PROPERTY_MANAGEMENT', pendingPurchase: null });
    const move = (table: Partial<BotTable>) => nextBotMove(view, always(0), { ...onlyBots('a'), mayOffer: () => true, ...table })!.action;
    expect(move({})).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', request: { propertyIds: ['umarizal'] } });
    expect(move({ mayOffer: () => false })).toEqual({ type: 'END_TURN' });
    expect(move({ mayOffer: undefined })).toEqual({ type: 'END_TURN' });
    expect(move({ isStandIn: () => true })).toEqual({ type: 'END_TURN' });
  });

  it('responde à placa "Vende-se" com uma oferta que não faria sem ela', () => {
    // Falta um terreno livre para o grupo: sem convite, uma peça só não compensa perguntar.
    const game = new TestGame({ players: 3 }).give('a', 'pelourinho').give('b', 'barra').roll('a', 4, 6);
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
    const table = { ...onlyBots('a'), mayOffer: () => true };
    expect(nextBotMove(toPublicState(game.state), always(0), table)!.action).toEqual({ type: 'END_TURN' });
    game.act('b', { type: 'SET_FOR_SALE', propertyId: 'barra', isOn: true });
    const { action } = nextBotMove(toPublicState(game.state), always(0), table)!;
    expect(action).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', request: { cash: 0, propertyIds: ['barra'] } });
    // Convite não é pechincha: a estimativa não pende para ele.
    const { offer, request } = action as Extract<typeof action, { type: 'PROPOSE_TRADE' }>;
    expect(tradeEstimate(game.state, { fromId: 'a', toId: 'b', offer, request }).favors).not.toBe('a');
  });

  it('entre dois títulos à venda que lhe fecham um grupo, pede o que rende mais, seja qual for a ordem das placas', () => {
    // Belém vem antes no tabuleiro, e Salvador rende mais: nem o primeiro da lista nem o último serve de atalho.
    for (const signs of [['barra', 'umarizal'], ['umarizal', 'barra']]) {
      const game = new TestGame({ players: 3 }).give('a', 'cidade-velha', 'pelourinho', 'rio-vermelho').give('b', 'barra', 'umarizal').roll('a', 4, 6);
      const table = { ...onlyBots('a'), mayOffer: () => true };
      for (const propertyId of signs) game.act('b', { type: 'SET_FOR_SALE', propertyId, isOn: true });
      expect(nextBotMove(toPublicState(game.state), always(0), table)!.action, signs.join()).toMatchObject({ type: 'PROPOSE_TRADE', request: { propertyIds: ['barra'] } });
      // O outro também serviria: havia mesmo uma escolha.
      const onlySmaller = { ...table, mayOffer: (_from: string, id: string) => id !== 'barra' };
      expect(nextBotMove(toPublicState(game.state), always(0), onlySmaller)!.action).toMatchObject({ type: 'PROPOSE_TRADE', request: { propertyIds: ['umarizal'] } });
    }
  });

  it('com placas pela mesa toda, tudo o que os bots propõem é possível, e nada pende para quem propõe', () => {
    let answered = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const rng = seededRng(seed);
      let { state } = createGame({ id: 'g', ruleset: createRuleset({ ...PRESETS[0]!.rules, startingTitles: 3 }), timeLimitMs: null, worthGoal: null, players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, color: 'coral', pawn: 'jangada' })) as never }, { rng, now: 0 });
      const act = (playerId: string, action: GameAction): void => void ({ state } = applyAction(state, playerId, action, { rng, now: 0 }));
      for (let i = 0; i < 260 && state.phase !== 'GAME_OVER'; i++) {
        // De vez em quando alguém põe uma placa em um título seu.
        const ids = Object.keys(state.properties).filter((id) => getPropertyActions(state, state.properties[id]!.ownerId ?? '', id).putUpForSale.allowed);
        if (ids.length > 0 && rng.int(5) === 0) {
          const propertyId = ids[rng.int(ids.length)]!;
          act(state.properties[propertyId]!.ownerId!, { type: 'SET_FOR_SALE', propertyId, isOn: true });
        }
        const { playerId, action } = nextBotMove(toPublicState(state), rng, { ...onlyBots('a', 'b', 'c', 'd'), mayOffer: () => rng.int(3) > 0 })!;
        if (action.type === 'PROPOSE_TRADE') {
          const asked = action.request.propertyIds;
          if (asked.length === 1 && state.forSale.includes(asked[0]!)) answered += 1;
          expect(tradeEstimate(state, { fromId: playerId, toId: action.toId, offer: action.offer, request: action.request }).favors, `semente ${seed}, jogada ${i}`).not.toBe(playerId);
        }
        // Uma proposta impossível lança aqui.
        act(playerId, action);
      }
    }
    expect(answered).toBeGreaterThan(5);
  });

  it('depois de um "não", espera 12 turnos pelo mesmo título, e o dobro a cada nova recusa, até um limite', () => {
    const memory = new OfferMemory();
    const ask = { playerId: 'a', action: { type: 'PROPOSE_TRADE' as const, toId: 'b', offer: side(10_000), request: side(0, ['barra']), acknowledgeMortgages: true } };
    expect(memory.mayOffer(1, 'a', 'barra')).toBe(true);
    const waits: number[] = [];
    for (let turn = 1, i = 0; i < 6; i++) {
      memory.note(turn, ask);
      let wait = 0;
      while (!memory.mayOffer(turn + wait, 'a', 'barra')) wait += 1;
      waits.push(wait);
      turn += wait;
    }
    expect(waits.slice(0, 3)).toEqual([12, 24, 48]);
    // Nunca desiste de vez: a mesa muda, e o que era ruim pode passar a servir.
    expect(waits.at(-1)).toBe(waits.at(-2));
    // A recusa vale para quem pediu, e só para aquele título.
    memory.note(1_000, ask);
    expect([memory.mayOffer(1_001, 'c', 'barra'), memory.mayOffer(1_001, 'a', 'urca')]).toEqual([true, true]);
  });

  it('quem acabou de ouvir uma proposta tem oito turnos de sossego, de qualquer bot e por qualquer título', () => {
    const memory = new OfferMemory();
    const ask = (toId: string) => ({ playerId: 'a', action: { type: 'PROPOSE_TRADE' as const, toId, offer: side(10_000), request: side(0, ['barra']), acknowledgeMortgages: true } });
    expect(memory.isAtPeace(5, 'b')).toBe(false);
    memory.note(5, { playerId: 'a', action: { type: 'END_TURN' } });
    expect(memory.isAtPeace(5, 'b')).toBe(false);
    memory.note(5, ask('b'));
    expect([5, 12, 13].map((turn) => memory.isAtPeace(turn, 'b'))).toEqual([true, true, false]);
    expect(memory.isAtPeace(5, 'c')).toBe(false);
    // Conta da última.
    memory.note(20, ask('b'));
    expect([27, 28].map((turn) => memory.isAtPeace(turn, 'b'))).toEqual([true, false]);
  });

  it('faz uma proposta por vez: com uma sem resposta, passa a vez sem procurar outra pessoa', () => {
    const game = new TestGame({ players: 3 }).give('a', 'cidade-velha', 'pelourinho', 'rio-vermelho').give('b', 'umarizal').give('c', 'barra').roll('a', 4, 6);
    const next = (): GameAction => nextBotMove(toPublicState(game.state), always(0), { ...onlyBots('a'), mayOffer: () => true })!.action;
    const first = next();
    expect(first.type).toBe('PROPOSE_TRADE');
    game.act('a', first);
    expect(next()).toEqual({ type: 'END_TURN' });
  });

  it('não pede dois títulos juntos se um deles acabou de ser recusado', () => {
    const game = new TestGame({ players: 3 }).give('a', 'pelourinho').give('b', 'rio-vermelho', 'barra').roll('a', 4, 6);
    const move = (...refused: string[]): GameAction =>
      nextBotMove(toPublicState(game.state), always(0), { ...onlyBots('a'), mayOffer: (_from, id) => !refused.includes(id) })!.action;
    expect(move()).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', request: { propertyIds: ['rio-vermelho', 'barra'] } });
    expect(move('barra')).toEqual({ type: 'END_TURN' });
    expect(move('rio-vermelho')).toEqual({ type: 'END_TURN' });
  });

  it('respeita o sossego de uma pessoa, menos pelo título em que ela pôs a placa', () => {
    const game = new TestGame({ players: 3 }).give('a', 'cidade-velha', 'pelourinho', 'rio-vermelho').give('b', 'umarizal').give('c', 'barra').roll('a', 4, 6);
    const move = (...resting: string[]): GameAction =>
      nextBotMove(toPublicState(game.state), always(0), { ...onlyBots('a'), mayOffer: () => true, isAtPeace: (id) => resting.includes(id) })!.action;
    expect(move('c')).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', request: { propertyIds: ['umarizal'] } });
    expect(move('b')).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'c', request: { propertyIds: ['barra'] } });
    expect(move('b', 'c')).toEqual({ type: 'END_TURN' });
    game.act('b', { type: 'SET_FOR_SALE', propertyId: 'umarizal', isOn: true });
    expect(move('b', 'c')).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', request: { propertyIds: ['umarizal'] } });
  });

  it('esquece as recusas de um título quando o dono põe a placa nele, e só dele', () => {
    const memory = new OfferMemory();
    const ask = (propertyId: string) => ({ playerId: 'a', action: { type: 'PROPOSE_TRADE' as const, toId: 'b', offer: side(10_000), request: side(0, [propertyId]), acknowledgeMortgages: true } });
    memory.note(5, ask('barra'));
    memory.note(5, ask('urca'));
    expect([memory.mayOffer(6, 'a', 'barra'), memory.mayOffer(6, 'a', 'urca')]).toEqual([false, false]);
    memory.invite('barra');
    expect([memory.mayOffer(6, 'a', 'barra'), memory.mayOffer(6, 'a', 'urca')]).toEqual([true, false]);
  });

  it('o que ele propõe nunca é pior para o outro na estimativa de troca', () => {
    let proposals = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const rng = seededRng(seed * 7);
      let state = newGame(seed, 2 + (seed % 4));
      for (let i = 0; i < 500 && state.phase !== 'GAME_OVER'; i++) {
        const { playerId, action } = chooseBotMove(state, rng);
        if (action.type === 'PROPOSE_TRADE') {
          proposals += 1;
          expect(tradeEstimate(state, { fromId: playerId, ...action }).favors).not.toBe(playerId);
        }
        state = applyAction(state, playerId, action, { rng, now: i }).state;
      }
    }
    expect(proposals).toBeGreaterThan(20);
  });

  it('retira na vez seguinte a proposta que ninguém respondeu', () => {
    const game = new TestGame({ players: 3 }).give('a', 'cidade-velha').give('b', 'umarizal');
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: side(200_000), request: side(0, ['umarizal']), acknowledgeMortgages: true });
    expect(nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!.action).toEqual({ type: 'CANCEL_TRADE', tradeId: game.state.trades[0]!.id });
  });

  it('a gente que pede barato demais, responde com o preço que serviria, e só então recusa', () => {
    const game = new TestGame({ players: 4 }).give('a', 'pampulha', 'savassi').give('b', 'santa-tereza');
    const table = { ...onlyBots('b', 'c', 'd'), mayOffer: () => true };
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: side(250_000), request: side(0, ['santa-tereza']), acknowledgeMortgages: true });
    const counter = nextBotMove(toPublicState(game.state), always(0), table)!;
    expect(counter).toMatchObject({ playerId: 'b', action: { type: 'PROPOSE_TRADE', toId: 'a', offer: { cash: 0, propertyIds: ['santa-tereza'] } } });
    const asked = counter.action.type === 'PROPOSE_TRADE' ? counter.action.request.cash : 0;
    expect(asked).toBeGreaterThan(250_000);
    game.act('b', counter.action);
    expect(nextBotMove(toPublicState(game.state), always(0), table)!.action.type).toBe('DECLINE_TRADE');
    // Outro bot não recebe contraproposta: os dois já fazem a mesma conta.
    const amongBots = { ...onlyBots('a', 'b', 'c', 'd'), mayOffer: () => true };
    game.state.trades = game.state.trades.slice(0, 1);
    expect(nextBotMove(toPublicState(game.state), always(0), amongBots)!.action.type).toBe('DECLINE_TRADE');
  });

  it('com o grupo na mão, constrói por igual até a terceira casa, hipotecando o que está solto se faltar dinheiro', () => {
    const game = new TestGame({ players: 4 }).giveGroup('a', 'salvador').give('a', 'savassi', 'urca').setCash('a', 330_000).place('a', 0).roll('a', 4, 6);
    const done: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { action } = nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!;
      if (action.type === 'END_TURN') break;
      done.push(action.type);
      game.act('a', action);
    }
    const levels = ['pelourinho', 'rio-vermelho', 'barra'].map((id) => game.property(id).level);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(2);
    expect(done).toContain('MORTGAGE');
    expect([game.property('savassi').mortgaged, game.property('urca').mortgaged]).toContain(true);
  });

  it('hipoteca para comprar só a peça que completa um grupo', () => {
    const offered = (owned: string[]) => {
      const game = new TestGame({ players: 3 }).give('a', ...owned).setCash('a', 60_000).place('a', 0).roll('a', 1, 2);
      return nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!.action.type;
    };
    expect(offered(['cidade-velha', 'savassi'])).toBe('MORTGAGE');
    expect(offered(['pelourinho', 'savassi'])).toBe('DECLINE_PURCHASE');
  });

  it('com o leilão ligado e os outros sem dinheiro, manda a leilão o que sairia mais caro na compra', () => {
    const rules = { auctionOnDecline: true };
    const decide = (rival: number) => {
      const game = new TestGame({ rules }).setCash('b', rival).place('a', 14).roll('a', 4, 6);
      return nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!.action.type;
    };
    expect(decide(1_500_000)).toBe('BUY');
    expect(decide(100_000)).toBe('DECLINE_PURCHASE');
  });

  it('no leilão, dá mais pela peça que completa o grupo dele, e nunca fica sem trocado', () => {
    const highest = (game: TestGame) => {
      let last = 0;
      for (let price = 10_000; price < 1_500_000; price += 10_000) {
        game.state.auction!.highestBid = price === 10_000 ? null : { playerId: 'b', amount: price - 10_000 };
        const { action } = nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!;
        if (action.type !== 'BID') break;
        expect(action.amount).toBeLessThan(game.player('a').cash);
        last = price;
      }
      return last;
    };
    const auction = (...owned: string[]) =>
      new TestGame({ players: 3, rules: { auctionOnDecline: true } }).give('a', ...owned).place('a', 0).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    const loose = highest(auction());
    const completing = highest(auction('cidade-velha'));
    expect(loose).toBeGreaterThanOrEqual(50_000);
    expect(completing).toBeGreaterThan(loose);
  });

  it('nunca gasta um turno inteiro andando em círculos, em nenhuma regra de construção', () => {
    for (const buildRule of BUILD_RULES) {
      for (let seed = 1; seed <= 10; seed++) {
        const rng = seededRng(seed * 31);
        let state = newGame(seed, 2 + (seed % 5), 'classica', { buildRule });
        let [turn, moves] = [0, 0];
        for (let i = 0; i < 1_500 && state.phase !== 'GAME_OVER'; i++) {
          moves = state.turn === turn ? moves + 1 : 0;
          turn = state.turn;
          if (moves > 150) expect.fail(`${buildRule}, semente ${seed}, turno ${turn}`);
          const { playerId, action } = chooseBotMove(state, rng);
          state = applyAction(state, playerId, action, { rng, now: i }).state;
        }
      }
    }
  });

  it('paga para sair enquanto há o que comprar lá fora, e só quando o saldo cobre', () => {
    const decide = (game: TestGame) => nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!.action.type;
    expect(decide(new TestGame().jail('a'))).toBe('PAY_BAIL');
    expect(decide(new TestGame().jail('a').setCash('a', 49_000))).toBe('ROLL');
    // Sem mais tentativas ela é obrigatória, e vira uma dívida a resolver.
    expect(decide(new TestGame().jail('a', 3).setCash('a', 10_000))).toBe('PAY_BAIL');
    expect(decide(new TestGame().jail('a').holdCard('a', 'op-habeas-corpus'))).toBe('USE_JAIL_PASS');
  });

  it('com o tabuleiro cheio de casas dos outros, a detenção é o lugar mais barato', () => {
    const game = new TestGame().jail('a').holdCard('a', 'op-habeas-corpus');
    for (const group of ['recife-olinda', 'fortaleza-natal', 'belo-horizonte']) game.giveGroup('b', group, 3);
    expect(nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!.action).toEqual({ type: 'ROLL' });
  });

  it('espera quando a vez é de gente', () => {
    const game = new TestGame({ players: 3 });
    expect(nextBotMove(toPublicState(game.state), always(0), onlyBots('b', 'c'))).toBeNull();
    expect(plainBotMove(toPublicState(game.state), onlyBots('b', 'c'))).toBeNull();
    expect(nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))).toEqual({ playerId: 'a', action: { type: 'ROLL' } });
  });

  it('decide o mesmo com qualquer ordem de baralho: não tem como espiar', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let state = newGame(seed, 4);
      const rng = seededRng(seed);
      for (let i = 0; i < 120 && state.phase !== 'GAME_OVER'; i++) {
        const reversed = structuredClone(state);
        for (const deck of Object.values(reversed.decks)) deck.draw.reverse();
        const everyone = onlyBots(...state.order);
        const move = nextBotMove(state, seededRng(i), everyone)!;
        expect(nextBotMove(reversed, seededRng(i), everyone)).toEqual(move);
        expect(nextBotMove(toPublicState(state), seededRng(i), everyone)).toEqual(move);
        state = applyAction(state, move.playerId, move.action, { rng, now: i }).state;
      }
    }
  });

  it.each(PRESETS.map(({ id }) => id))('%s: com gente que faz qualquer coisa, nem o bot nem a saída simples são recusados', (preset) => {
    for (let seed = 1; seed <= 4; seed++) {
      const rng = seededRng(seed * 101);
      let state = newGame(seed, 2 + (seed % 5), preset);
      const bots = onlyBots(...state.order.filter((_, i) => i % 2 === 0));
      for (let i = 0; i < 700 && state.phase !== 'GAME_OVER'; i++) {
        const plain = plainBotMove(toPublicState(state), bots);
        const chosen = nextBotMove(toPublicState(state), rng, bots);
        // As duas concordam sobre haver ou não o que fazer: senão a mesa pararia, ou alguém jogaria por uma pessoa.
        expect(plain === null).toBe(chosen === null);
        if (plain) expect(() => applyAction(state, plain.playerId, plain.action, { rng: seededRng(i), now: i })).not.toThrow();
        const { playerId, action } = chosen ?? humanMove(state, bots, rng);
        if (!chosen) expect(bots.isBot(actingPlayerId(state) ?? '')).toBe(false);
        state = applyAction(state, playerId, action, { rng, now: i }).state;
        expect(findInvariantViolations(state)).toEqual([]);
      }
    }
  });
});

function humanMove(state: GameState, bots: BotTable, rng: ReturnType<typeof seededRng>) {
  for (let i = 0; i < 400; i++) {
    const move = chooseRandomMove(state, rng);
    if (!bots.isBot(move.playerId)) return move;
  }
  throw new Error(`ninguém para jogar na fase ${state.phase}`);
}

function newGame(seed: number, players: number, preset = 'classica', changes: Partial<TableRules> = {}): GameState {
  const rules = { ...PRESETS.find(({ id }) => id === preset)!.rules, ...changes };
  return createGame(
    {
      id: `bot-${seed}`,
      ruleset: createRuleset(rules),
      timeLimitMs: null,
      worthGoal: null,
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: 'coral', pawn: 'jangada' }) as never),
    },
    { rng: seededRng(seed), now: 0 },
  ).state;
}
