import type { CardEffect, CardId, DeckId, EventCard } from '@rota/shared';
import { positionOf } from './board';

type CardRow = [id: CardId, name: string, text: string, effect: CardEffect];

const OPPORTUNITIES: CardRow[] = [
  ['op-edital', 'Edital aprovado', 'Seu projeto cultural foi contemplado pela prefeitura. Receba CR$ 100.000.', { type: 'RECEIVE', amount: 100_000 }],
  ['op-safra', 'Safra recorde', 'A cooperativa em que você investiu colheu como nunca. Receba CR$ 80.000 em dividendos.', { type: 'RECEIVE', amount: 80_000 }],
  ['op-pastel', 'Pastel esgotado', 'Sua barraca na feira vendeu tudo antes das dez da manhã. Receba CR$ 40.000.', { type: 'RECEIVE', amount: 40_000 }],
  ['op-aplicativo', 'Aplicativo no ar', 'Aquela startup de amigos finalmente deu lucro. Receba CR$ 150.000.', { type: 'RECEIVE', amount: 150_000 }],
  ['op-cristaleira', 'Cristaleira da avó', 'A peça empoeirada da sala era uma raridade. Receba CR$ 60.000 pelo leilão.', { type: 'RECEIVE', amount: 60_000 }],
  ['op-mutirao', 'Mutirão do bairro', 'Você reformou a praça com os vizinhos e ganhou um incentivo. Receba CR$ 50.000.', { type: 'RECEIVE', amount: 50_000 }],
  ['op-cashback', 'Troco esquecido', 'Você achou dinheiro no bolso do casaco de inverno. Receba CR$ 20.000.', { type: 'RECEIVE', amount: 20_000 }],
  ['op-vaquinha', 'Vaquinha da laje', 'Todo mundo ajuda a bater a sua laje. Receba CR$ 20.000 de cada jogador.', { type: 'COLLECT_FROM_EACH', amount: 20_000 }],
  ['op-bolao', 'Bolão da firma', 'Você acertou o placar da final. Receba CR$ 30.000 de cada jogador.', { type: 'COLLECT_FROM_EACH', amount: 30_000 }],
  ['op-roda-de-samba', 'Roda de samba', 'Vá até o Rio Vermelho curtir a noite. Se passar pelo Início, receba o salário.', { type: 'ADVANCE_TO', position: positionOf('rio-vermelho') }],
  ['op-feriadao', 'Feriadão na praia', 'Vá até Ponta Negra. Se passar pelo Início, receba o salário.', { type: 'ADVANCE_TO', position: positionOf('ponta-negra') }],
  ['op-convite', 'Convite para a capital', 'Vá até o Lago Sul para uma reunião importante.', { type: 'ADVANCE_TO', position: positionOf('lago-sul') }],
  ['op-recomeco', 'Vento a favor', 'Avance direto até o Início e receba o salário.', { type: 'ADVANCE_TO', position: positionOf('inicio') }],
  ['op-visita-tecnica', 'Visita técnica', 'Avance até a próxima empresa do percurso. Se estiver livre, você pode comprá-la.', { type: 'ADVANCE_TO_NEAREST_COMPANY' }],
  ['op-estacionamento', 'Terreno alugado', 'Um circo alugou seu terreno baldio por uma temporada. Receba CR$ 70.000.', { type: 'RECEIVE', amount: 70_000 }],
  ['op-habeas-corpus', 'Habeas corpus', 'Guarde esta carta. Ela tira você da detenção uma vez e pode ser negociada.', { type: 'JAIL_PASS' }],
];

const SETBACKS: CardRow[] = [
  ['co-infiltracao', 'Infiltração no teto', 'A chuva achou o caminho da sua sala. Pague CR$ 40.000 pelo conserto.', { type: 'PAY', amount: 40_000 }],
  ['co-embargo', 'Obra embargada', 'Faltou um carimbo na licença. Pague CR$ 80.000 para regularizar.', { type: 'PAY', amount: 80_000 }],
  ['co-iluminacao', 'Iluminação pública', 'A rua ganhou postes novos. Contribua com CR$ 30.000.', { type: 'PAY', amount: 30_000 }],
  ['co-celular', 'Celular no mar', 'A foto ficou linda, o aparelho nem tanto. Pague CR$ 35.000.', { type: 'PAY', amount: 35_000 }],
  ['co-boleto', 'Boleto vencido', 'Ele estava embaixo da pilha de panfletos. Pague CR$ 50.000 com juros.', { type: 'PAY', amount: 50_000 }],
  ['co-caminhao', 'Mudança atrapalhada', 'O sofá não passou pela porta e foi pela janela. Pague CR$ 60.000.', { type: 'PAY', amount: 60_000 }],
  ['co-gerador', 'Apagão no condomínio', 'Você bancou o gerador da festa junina. Pague CR$ 25.000.', { type: 'PAY', amount: 25_000 }],
  ['co-rodada', 'Rodada por sua conta', 'Você perdeu a aposta do truco. Pague CR$ 15.000 a cada jogador.', { type: 'PAY_EACH', amount: 15_000 }],
  ['co-churrasco', 'Churrasco de última hora', 'Convidou todo mundo e esqueceu de cobrar. Pague CR$ 25.000 a cada jogador.', { type: 'PAY_EACH', amount: 25_000 }],
  ['co-enchente', 'Temporal de verão', 'Repare seus imóveis: CR$ 25.000 por casa e CR$ 100.000 por hotel.', { type: 'REPAIRS', perHouse: 25_000, perHotel: 100_000 }],
  ['co-fachada', 'Vistoria da fachada', 'Pinte e faça o reboco: CR$ 15.000 por casa e CR$ 60.000 por hotel.', { type: 'REPAIRS', perHouse: 15_000, perHotel: 60_000 }],
  ['co-desvio', 'Rua interditada', 'Um bloco de carnaval tomou a avenida. Recue 3 casas.', { type: 'MOVE_BACK', steps: 3 }],
  ['co-chave', 'Chave esquecida', 'Você trancou o portão com a chave dentro. Recue 2 casas.', { type: 'MOVE_BACK', steps: 2 }],
  ['co-conexao', 'Bagagem extraviada', 'Sua mala foi parar na Cidade Velha. Vá buscá-la e receba o salário ao passar pelo Início.', { type: 'ADVANCE_TO', position: positionOf('cidade-velha') }],
  ['co-mandado', 'Contrato suspeito', 'A assinatura não conferiu. Vá direto para a detenção, sem receber salário.', { type: 'GO_TO_JAIL' }],
  ['co-advogada', 'Prima advogada', 'Nem tudo é azar: guarde esta carta. Ela tira você da detenção uma vez e pode ser negociada.', { type: 'JAIL_PASS' }],
];

function toCards(deck: DeckId, rows: CardRow[]): EventCard[] {
  return rows.map(([id, name, text, effect]) => ({
    id,
    deck,
    name,
    // O espaço que não quebra: "CR$" nunca fica sozinho no fim de uma linha.
    text: text.replaceAll('CR$ ', 'CR$\u00a0'),
    effect,
    keepable: effect.type === 'JAIL_PASS',
  }));
}

export const CARDS: readonly EventCard[] = [
  ...toCards('OPORTUNIDADE', OPPORTUNITIES),
  ...toCards('CONTRATEMPO', SETBACKS),
];

const cardById = new Map(CARDS.map((card) => [card.id, card]));

export function getCard(id: CardId): EventCard {
  const card = cardById.get(id);
  if (!card) throw new Error(`Carta desconhecida: ${id}`);
  return card;
}

export function cardIdsOfDeck(deck: DeckId): CardId[] {
  return CARDS.filter((card) => card.deck === deck).map((card) => card.id);
}
