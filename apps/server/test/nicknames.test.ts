import { afterEach, describe, expect, it } from 'vitest';
import { isOffensiveName } from '../src/services/nicknames';
import { TestServer } from './harness';

describe('filtro de apelidos', () => {
  it.each(['Merda', 'PUTA', 'puuuta', 'p.u.t.a', 'P U T A', 'filho da puta', 'put4', 'puta123', 'Caralhudo', 'c4r4lh0', 'foda-se', 'Cuzão', 'cu', 'Hitler', 'nazista', 'fdp'])(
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
    // Mudar só a peça não passa pelo apelido.
    await bia.ok('player:update', { pawn: 'tucano' });
    expect(bia.room!.players.map((player) => player.name)).toEqual(['Ana', 'Bia']);
  });
});
