import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { SerialQueue } from './serialQueue';

/**
 * Uma das combinações que a OWASP recomenda para o scrypt. São 16 MB e cerca de um décimo de segundo por senha,
 * fora do laço de eventos: quem levasse o banco testaria poucas por segundo, e a mesa não percebe.
 */
const COST = { exponent: 14, blockSize: 8, parallelism: 5 };
const SALT_BYTES = 16;
const KEY_BYTES = 32;

/**
 * O Node tem quatro ajudantes para o que é demorado, e são os mesmos que leem os arquivos da página. As senhas ocupam no
 * máximo dois: muitas de uma vez fazem fila entre si, e não param o site.
 */
const lanes = [new SerialQueue(), new SerialQueue()];
let turn = 0;

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  turn = (turn + 1) % lanes.length;
  return lanes[turn]!.run(
    () =>
      new Promise((done, fail) => {
        scrypt(password, salt, KEY_BYTES, options, (error, key) => (error ? fail(error) : done(key)));
      }),
  );
}

/**
 * O custo vai junto, para poder subir um dia sem invalidar as senhas já guardadas. Em hexadecimal e com "-", o
 * texto inteiro é uma sequência só, que o log reconhece como segredo e apaga.
 */
export async function hashPassword(password: string): Promise<string> {
  const { exponent, blockSize, parallelism } = COST;
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, { N: 2 ** exponent, r: blockSize, p: parallelism });
  return ['scrypt', exponent, blockSize, parallelism, salt.toString('hex'), key.toString('hex')].join('-');
}

export async function isSamePassword(password: string, stored: string): Promise<boolean> {
  const [, exponent, blockSize, parallelism, salt = '', key = ''] = stored.split('-');
  const expected = Buffer.from(key, 'hex');
  const actual = await derive(password, Buffer.from(salt, 'hex'), {
    N: 2 ** Number(exponent),
    r: Number(blockSize),
    p: Number(parallelism),
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
