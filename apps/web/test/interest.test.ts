import { TestGame } from '@rota/game-engine/testing';
import { expect, it } from 'vitest';
import { interestOf, interestText } from '../src/features/trade/interest';

const table = (): TestGame => new TestGame({ players: 3 }).give('a', 'pelourinho', 'umarizal', 'saci', 'urca').give('b', 'rio-vermelho', 'barra', 'boitata').give('c', 'cidade-velha');
const says = (propertyId: string, receiverId: string, isMe = false): string | null => {
  const interest = interestOf(table().state, propertyId, receiverId);
  return interest && interestText(interest, { name: 'Bia', isMe });
};

it('diz quando o título fecha o grupo de quem o receberia', () => {
  expect(says('pelourinho', 'b')).toBe('Fecha o grupo de Bia');
  expect(says('umarizal', 'c', true)).toBe('Fecha o seu grupo');
});

it('diz quantos do grupo a pessoa já tem, quando ainda falta outro', () => {
  expect(says('rio-vermelho', 'a')).toBe('Bia já tem 1 de 3');
  expect(says('barra', 'a', true)).toBe('Você já tem 1 de 3');
});

it('não conta o que a pessoa entrega na mesma troca: pedindo uma metade do grupo, a outra não o fecha', () => {
  const state = table().state;
  expect(interestOf(state, 'pelourinho', 'b', ['barra'])).toEqual({ held: 1, total: 3, closes: false });
  expect(interestOf(state, 'cidade-velha', 'a', ['umarizal'])).toBeNull();
  expect(interestOf(state, 'cidade-velha', 'a', ['saci'])).toMatchObject({ closes: true });
});

it('não diz nada de um grupo em que a pessoa não tem nenhum, nem de empresas', () => {
  expect(says('urca', 'b')).toBeNull();
  expect(says('pelourinho', 'c')).toBeNull();
  expect(says('saci', 'b')).toBeNull();
});
