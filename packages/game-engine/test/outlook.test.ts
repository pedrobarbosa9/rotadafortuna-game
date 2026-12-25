import { describe, expect, it } from 'vitest';
import { ROLL_WAYS, applyAction, rollOutlook, type RollOutlook } from '../src';
import { TestGame, chooseBotMove, seededRng } from '../src/testing';

/** O que o jogo cobra de verdade em cada uma das 36 combinações, antes de qualquer carta. */
function played({ state, now }: Pick<TestGame, 'state' | 'now'>, playerId: string): RollOutlook {
  const outlook: RollOutlook = { ways: 0, worst: null };
  for (let i = 0; i < ROLL_WAYS; i++) {
    const dice = [Math.floor(i / 6), i % 6];
    // Depois dos dados, o baralho pode ser refeito: a ordem dele não importa aqui.
    const { events } = applyAction(state, playerId, { type: 'ROLL' }, { rng: { int: () => dice.shift() ?? 0 }, now });
    const card = events.findIndex(({ type }) => type === 'CARD_DRAWN');
    for (const event of card === -1 ? events : events.slice(0, card)) {
      const charge = event.type === 'DEBT_PENDING' ? event.debt : event.type === 'MONEY' ? event : null;
      if (charge?.reason !== 'RENT') continue;
      outlook.ways += 1;
      if (charge.amount > (outlook.worst?.rent ?? 0)) outlook.worst = { propertyId: charge.propertyId!, rent: charge.amount };
    }
  }
  return outlook;
}

describe('o que o próximo lançamento pode custar', () => {
  it('conta só títulos dos outros que cobram, e aponta o mais caro', () => {
    const game = new TestGame().giveGroup('b', 'belem', 5).give('b', 'pelourinho').give('a', 'rio-vermelho').mortgaged('pelourinho');
    // Do Início: Umarizal a 3 (duas combinações). A Cidade Velha fica a 1, e com dois dados não se anda 1.
    expect(rollOutlook(game.state, 'a')).toEqual({ ways: 2, worst: { propertyId: 'umarizal', rent: 340_000 } });
    expect(rollOutlook(new TestGame().state, 'a')).toEqual({ ways: 0, worst: null });
  });

  it('a terceira dupla leva à detenção sem andar, e de lá só a dupla anda', () => {
    const game = new TestGame().give('b', 'umarizal', 'saci', 'pelourinho');
    game.state.doublesCount = 2;
    const free = new TestGame().give('b', 'umarizal', 'saci', 'pelourinho');
    expect(rollOutlook(free.state, 'a').ways - rollOutlook(game.state, 'a').ways).toBeGreaterThan(0);
    expect(rollOutlook(game.state, 'a')).toEqual(played(game, 'a'));
    const jailed = new TestGame().give('b', 'recife-antigo', 'alto-da-se').jail('a');
    expect(rollOutlook(jailed.state, 'a')).toEqual(played(jailed, 'a'));
  });

  it('bate com o que o jogo cobra, em partidas inteiras', () => {
    let compared = 0;
    for (const seed of [1, 2, 3]) {
      const rng = seededRng(seed);
      const game = new TestGame({ players: 4 });
      for (let i = 0; i < 1_200 && game.state.phase !== 'GAME_OVER'; i++) {
        const { currentPlayerId: id, phase } = game.state;
        if (phase === 'WAITING_FOR_ROLL') {
          const outlook = rollOutlook(game.state, id);
          const real = played(game, id);
          expect({ ways: outlook.ways, rent: outlook.worst?.rent }, `semente ${seed}, passo ${i}`).toEqual({ ways: real.ways, rent: real.worst?.rent });
          compared += outlook.ways > 0 ? 1 : 0;
        }
        const { playerId, action } = chooseBotMove(game.state, rng);
        game.state = applyAction(game.state, playerId, action, { rng, now: game.now }).state;
      }
    }
    expect(compared).toBeGreaterThan(200);
  });
});
