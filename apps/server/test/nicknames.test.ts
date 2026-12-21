import { playerNameSchema } from '@rota/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { isOffensiveName, looksLike } from '../src/services/nicknames';
import { TestServer } from './harness';

describe('filtro de apelidos', () => {
  it.each(['Merda', 'PUTA', 'puuuta', 'p.u.t.a', 'P U T A', 'filho da puta', 'put4', 'puta123', 'Caralhudo', 'c4r4lh0', 'foda-se', 'Cuzão', 'cu', 'Hitler', 'nazista', 'fdp', 'ｐｕｔａ', '𝐦𝐞𝐫𝐝𝐚', 'putº'])(
    'recusa %s',
    (name) => expect(isOffensiveName(name)).toBe(true),
  );

  // Recusar o nome de alguém é pior do que deixar passar uma piada.
  it.each([
    'Ana', 'Bia', 'Caio', 'Paula', 'Cuca', 'Curió', 'Curitiba', 'Pinto', 'Veado', 'Rola', 'Deputado', 'Reputação',
    'Computador', 'Disputa', 'Corneta', 'Nazaré', 'Nazir', 'Porrete', 'Bosque', 'Viaduto', 'Vadico', 'Assunção',
    'Anna', 'Otto', 'Isabella', 'R2D2', 'Zé 10', 'J. P.', "D'Ávila", 'Maria-Clara', 'Capivara', 'Peixe Boi', 'Escrivão',
  ])('aceita %s', (name) => expect(isOffensiveName(name)).toBe(false));
});

/** Escritos por código: na tela, vários deles não se distinguem ou não aparecem. */
describe('apelido que se lê na mesa', () => {
  const PILE = '\u0336\u0315\u0321\u0322\u0327';
  it.each([
    ['só preenchimento coreano, que é invisível', '\u3164\u3164'],
    ['o mesmo, na forma estreita', '\uFFA0\uFFA0'],
    ['nome com letra invisível, para imitar outro', 'João\u3164'],
    ['nome com seletor de variação', 'João\uFE0F'],
    ['nome com espaço de largura zero', 'Jo\u200Bão'],
    ['nome com inversão da direção do texto', '\u202EJoão'],
    ['nome com qualquer outro controle de direção', 'Jo\u2066ã\u2069o'],
    ['nome com espaço estreito que não quebra, que vira espaço comum', '\u202F\u202F'],
    ['acentos empilhados', `Jo${PILE}`],
    ['três acentos além do que a letra já tem', 'a\u0336\u0315\u0321na'],
    ['só acentos', '\u0301\u0301\u0301'],
    ['acento solto depois de um espaço', 'Ana \u0301\u0302'],
    ['só pontuação', '..'],
    ['só traços', "-_'"],
  ])('recusa %s', (_what, name) => expect(playerNameSchema.safeParse(name).success).toBe(false));

  it.each([
    'Ana', 'João', 'Jo\u0061\u0303o', 'Zé 10', 'J.', '10', 'Mª Clara', 'Zé 2º', "D'Ávila", 'Maria-Clara', 'Nguyễn', 'Ệ Ễ',
    '李小龙', '홍길동', 'Иван', 'محمد', 'हूँ मैं', 'ที่นี่',
  ])('aceita %s', (name) => expect(playerNameSchema.parse(name)).toBe(name.normalize('NFC')));
});

describe('apelido que passaria por outro', () => {
  // As letras trocadas vão por código: na tela, o par parece repetido.
  it.each([
    ['caixa', 'Ana', 'ANA'],
    ['acento', 'João', 'Joao'],
    ['acento em duas partes', 'João', 'Jo\u0061\u0303o'],
    ['largura dupla', 'Ana', '\uFF21\uFF4E\uFF41'],
    ['letra matemática', 'Ana', '\u{1D400}na'],
    ['cirílico no lugar do latino', 'Ana', '\u0410n\u0430'],
    ['grego no lugar do latino', 'Beto', '\u0392et\u03BF'],
    ['i maiúsculo no lugar do L', 'lara', 'Iara'],
    ['um no lugar do L', 'lara', '1ara'],
    ['zero no lugar do O maiúsculo', 'OTTO', '0TT0'],
  ])('confunde por %s', (_what, a, b) => {
    expect(looksLike(a, b)).toBe(true);
    expect(looksLike(b, a)).toBe(true);
  });

  it.each([
    ['Lara', 'Iara'], ['Ana', 'Anna'], ['Bia', 'Bio'], ['Carla', 'Cariá'], ['Zé 1', 'Zé 2'], ['Иван', 'Иво'], ['Lia', 'Lea'], ['Eli', 'Ela'],
  ])('não confunde %s com %s', (a, b) => expect(looksLike(a, b)).toBe(false));

  it('é recusado na sala, ao entrar e ao trocar de apelido', async () => {
    const server = await new TestServer().start();
    try {
      const [ana, bia] = [await server.client(), await server.client()];
      const code = await ana.create('Ana');
      expect(await bia.refused('room:join', { code, name: '\u0410n\u0430' })).toBe('NAME_TAKEN');
      await bia.join(code, 'Bia');
      expect(await bia.refused('player:update', { name: 'An\u0430' })).toBe('NAME_TAKEN');
    } finally {
      await server.stop();
    }
  });
});

describe('apelido ofensivo no servidor', () => {
  let server: TestServer;
  afterEach(() => server.stop());

  it('é recusado ao criar, entrar e trocar de apelido, com uma saída educada', async () => {
    server = await new TestServer().start();
    const [ana, bia] = [await server.client(), await server.client()];
    const refusal = { ok: false, error: { code: 'NAME_NOT_ALLOWED', message: expect.stringContaining('Escolha outro') } };
    const refused = await ana.send('room:create', { name: 'Merda' });
    expect(refused).toEqual(refusal);
    // A mensagem não repete o termo nem diz que regra o pegou.
    expect(JSON.stringify(refused)).not.toMatch(/merda|lista|filtro/i);

    const code = await ana.create('Ana');
    expect(await bia.send('room:join', { code, name: 'm3rda' })).toEqual(refusal);
    await bia.join(code, 'Bia');
    expect(await bia.send('player:update', { name: 'Puta' })).toEqual(refusal);
    expect(await bia.refused('player:update', { name: '\u3164\u3164' })).toBe('INVALID_PAYLOAD');
    // Mudar só a peça não passa pelo apelido.
    await bia.ok('player:update', { pawn: 'tucano' });
    expect(bia.room!.players.map((player) => player.name)).toEqual(['Ana', 'Bia']);
  });
});
