/**
 * Filtro leve de apelidos: barra o óbvio, não quem se esforça para burlar. Termos que também são
 * sobrenome, bicho ou comida (Pinto, veado, rola) ficam de fora: recusar o nome de alguém é pior
 * do que deixar passar uma piada. A lista vive só no servidor, para não ir na página.
 */

/** Valem como palavra inteira, porque aparecem dentro de palavras comuns (reputação, curiosa). */
const WORDS = [
  'arrombado', 'arrombada', 'bosta', 'buceta', 'boceta', 'corno', 'corna', 'cu', 'cuzao', 'cuzona', 'cuzinho',
  'escroto', 'escrota', 'fdp', 'foda', 'fodao', 'fodase', 'foder', 'fodido', 'fodida', 'merda', 'nazi', 'pnc', 'porra',
  'puta', 'putinha', 'puto', 'putaria', 'sapatao', 'traveco', 'vadia', 'vagabunda', 'viado', 'viadinho', 'vsf', 'vtnc', 'xereca', 'xoxota',
];
/** Valem em qualquer posição da palavra: não há nome comum que os contenha. */
const PARTS = ['caralh', 'estupr', 'hitler', 'nazist', 'pedofil', 'piroca', 'punhet'];

const LOOKALIKES: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

/** NFKD, e não NFD: letras de largura dupla, matemáticas e sobrescritas (ｐ, 𝐩, º) voltam a ser as comuns. */
const plain = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
/** "puuuta" e "puta" viram a mesma coisa. */
const squeeze = (text: string): string => text.replace(/(.)\1+/g, '$1');

const words = new Set(WORDS.map(squeeze));
const parts = PARTS.map(squeeze);

const isBad = (word: string): boolean =>
  words.has(word) || words.has(word.replace(/s$/, '')) || parts.some((part) => word.includes(part));

export function isOffensiveName(name: string): boolean {
  const tokens = plain(name).split(/[^a-z0-9]+/).filter(Boolean);
  // Letras soltas contam como uma palavra só: "p.u.t.a".
  const spelled = tokens.filter((token) => token.length === 1).join('');
  return [...tokens, spelled].some((token) => {
    const read = token.replace(/\d/g, (digit) => LOOKALIKES[digit] ?? '');
    const letters = token.replace(/\d/g, '');
    return isBad(squeeze(read)) || isBad(squeeze(letters));
  });
}

/**
 * Letras cirílicas e gregas que se desenham como as latinas. Só as idênticas na tela: quem escreve o próprio nome
 * em russo ou grego não é afetado, porque a troca vale apenas para comparar.
 */
const TWINS = new Map(
  Object.entries({
    a: 'аα', c: 'сϲ', d: 'ԁ', e: 'е', h: 'һ', i: 'іιı', j: 'ј', o: 'оοօ', p: 'рρ', q: 'ԛ', s: 'ѕ', u: 'υս', v: 'ν',
    w: 'ԝ', x: 'х', y: 'у', A: 'АΑ', B: 'ВΒ', C: 'СϹ', E: 'ЕΕ', H: 'НΗ', I: 'ІΙ', J: 'Ј', K: 'КΚ', M: 'МΜ', N: 'Ν',
    O: 'ОΟ', P: 'РΡ', S: 'Ѕ', T: 'ТΤ', X: 'ХΧ', Y: 'УΥ', Z: 'Ζ',
  }).flatMap(([latin, twins]) => [...twins].map((twin): [string, string] => [twin, latin])),
);

/** Sem acentos, sem variações de largura e com as letras gêmeas trocadas pelas latinas. */
const latinized = (name: string): string =>
  [...name.normalize('NFKD').replace(/\p{M}/gu, '')].map((letter) => TWINS.get(letter) ?? letter).join('');

/** "Iara", "lara" e "1ara" se desenham igual; "Lara", não. Por isso esta comparação distingue maiúsculas. */
const drawn = (name: string): string => latinized(name).replace(/[I1]/g, 'l').replace(/0/g, 'O');

/** Um apelido passaria pelo outro na mesa: muda só a caixa, o acento ou letras que se desenham igual. */
export const looksLike = (a: string, b: string): boolean =>
  latinized(a).toLowerCase() === latinized(b).toLowerCase() || drawn(a) === drawn(b);
