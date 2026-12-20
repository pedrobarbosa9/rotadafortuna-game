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
