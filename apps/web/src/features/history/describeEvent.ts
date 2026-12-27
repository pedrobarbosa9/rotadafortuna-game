import { getCard, getGroup, getTitle } from '@rota/game-engine';
import {
  formatMoney,
  type EconomyConfig,
  type GameEvent,
  type GameView,
  type MoneyReason,
  type Party,
  type PlayerId,
  type PropertyId,
  type Trade,
  type TradeSide,
} from '@rota/shared';
import { rentReason } from '../titles/rentReason';

export interface EventLine {
  text: string;
  tone: 'neutral' | 'good' | 'bad';
  actorId: PlayerId | null;
}

/** O que é preciso saber da partida para contar um evento: quem joga e com que regras. */
export type EventScene = Pick<GameView, 'players' | 'ruleset'>;
type Naming = (party: Party) => string;

const title = (id: PropertyId): string => getTitle(id).name;

export function listSide(side: TradeSide): string {
  return new Intl.ListFormat('pt-BR').format([
    ...side.propertyIds.map(title),
    ...side.cardIds.map((id) => `carta ${getCard(id).name}`),
    ...(side.cash > 0 ? [formatMoney(side.cash)] : []),
  ]);
}

const describeTrade = (trade: Trade): string => `${listSide(trade.offer)} por ${listSide(trade.request)}`;

/** Motivos já contados pelo evento principal (compra, construção, negociação, falência). */
const SILENT_REASONS: ReadonlySet<MoneyReason> = new Set<MoneyReason>([
  'PURCHASE',
  'AUCTION',
  'BUILD',
  'TRADE',
  'BANKRUPTCY',
]);

/** ", com 2 casas", para quem não viu a cobrança entender o valor. */
function withRentReason(economy: EconomyConfig, charge: Extract<GameEvent, { type: 'MONEY' }>): string {
  const reason = rentReason(economy, charge);
  return reason ? `, ${reason}` : '';
}

function buildCost(id: PropertyId): string {
  const land = getTitle(id);
  return land.kind === 'LAND' ? ` por ${formatMoney(land.buildCost)}` : '';
}

function moneyText(event: Extract<GameEvent, { type: 'MONEY' }>, name: Naming, economy: EconomyConfig): string {
  const { from, to, propertyId } = event;
  const amount = formatMoney(event.amount);
  switch (event.reason) {
    case 'SALARY':
      return `${name(to)} passou pelo Início e recebeu ${amount}.`;
    case 'RENT':
      return `${name(from)} pagou ${amount} de aluguel a ${name(to)} por ${title(propertyId!)}${withRentReason(economy, event)}.`;
    case 'TAX':
      return `${name(from)} caiu na malha fina e pagou ${amount}.`;
    case 'BONUS':
      return `${name(to)} recebeu ${amount} de restituição.`;
    case 'BAIL':
      return `${name(from)} pagou ${amount} de fiança.`;
    case 'SQUARE_PRIZE':
      return `${name(to)} parou na Praça Livre e levou o prêmio de ${amount}.`;
    case 'DEAL_BALANCE':
      return `${name(to)} recebeu ${amount}, a diferença para os títulos mais caros do sorteio.`;
    case 'BUILDING_SALE':
      return `${name(to)} recebeu ${amount} pelas construções vendidas.`;
    case 'MORTGAGE':
      return `${name(to)} recebeu ${amount} pela hipoteca de ${title(propertyId!)}.`;
    case 'REDEEM':
      return `${name(from)} pagou ${amount} pelo resgate de ${title(propertyId!)}.`;
    case 'TRANSFER_FEE':
      return `${name(from)} pagou ${amount} de taxa de cartório.`;
    default:
      if (from === 'BANK') return `${name(to)} recebeu ${amount} do banco.`;
      return `${name(from)} pagou ${amount} ${to === 'BANK' ? 'ao banco' : `a ${name(to)}`}.`;
  }
}

/** Frase do histórico para cada evento. Null quando outro evento já conta a mesma história. */
export function describeEvent(event: GameEvent, { players, ruleset: { economy } }: EventScene): EventLine | null {
  const name: Naming = (party) => (party === 'BANK' ? 'o banco' : (players[party]?.name ?? 'Alguém'));
  const line = (actorId: PlayerId | null, text: string, tone: EventLine['tone'] = 'neutral'): EventLine => ({
    actorId,
    text,
    tone,
  });

  switch (event.type) {
    case 'GAME_STARTED':
      return line(null, `A partida começou. Cada jogador recebeu ${formatMoney(event.startingCash)}.`);
    case 'TITLES_DEALT':
      return line(event.playerId, `${name(event.playerId)} começou com ${new Intl.ListFormat('pt-BR').format(event.propertyIds.map(title))}.`, 'good');
    case 'TURN_STARTED':
      return line(event.playerId, `Turno ${event.turn}: vez de ${name(event.playerId)}.`);
    case 'PARTY_STARTED':
      return line(event.playerId, `${name(event.playerId)} levou a festa para ${title(event.propertyId)}: aluguel em dobro.`, 'good');
    case 'FESTIVAL_STARTED':
      return line(null, `Festa nos bairros de ${getGroup(event.groupId).name}: aluguel em dobro por ${event.turns} turnos.`);
    case 'TURN_TIMED_OUT':
      return line(event.playerId, `O prazo de ${name(event.playerId)} acabou, e o jogo concluiu o turno.`, 'bad');
    case 'DICE_ROLLED': {
      const [a, b] = event.dice;
      const double = event.purpose === 'MOVE' && event.doublesCount > 0 ? ' Dupla!' : '';
      return line(event.playerId, `${name(event.playerId)} lançou os dados: ${a} + ${b}.${double}`);
    }
    case 'PLAYER_MOVED':
      return null;
    case 'MONEY': {
      if (SILENT_REASONS.has(event.reason)) return null;
      const received = event.from === 'BANK';
      return line(received ? (event.to as PlayerId) : event.from, moneyText(event, name, economy), received ? 'good' : 'bad');
    }
    case 'PROPERTY_BOUGHT':
      return line(
        event.playerId,
        `${name(event.playerId)} comprou ${title(event.propertyId)} por ${formatMoney(event.price)}.`,
      );
    case 'PURCHASE_DECLINED':
      return line(event.playerId, `${name(event.playerId)} não quis comprar ${title(event.propertyId)}.`);
    case 'RENT_SKIPPED':
      return line(
        event.playerId,
        `${title(event.propertyId)} está hipotecado: ${name(event.playerId)} não paga aluguel.`,
      );
    case 'CARD_DRAWN': {
      const card = getCard(event.cardId);
      return line(event.playerId, `${name(event.playerId)} tirou a carta ${card.name}: ${card.text}`);
    }
    case 'JAILED': {
      const why = { SPACE: '', DOUBLES: ' por três duplas seguidas', CARD: ' por causa da carta' }[event.reason];
      return line(event.playerId, `${name(event.playerId)} foi para a detenção${why}.`, 'bad');
    }
    case 'JAIL_ROLL_FAILED':
      return line(
        event.playerId,
        `${name(event.playerId)} não tirou dupla e continua na detenção (tentativa ${event.attempts}).`,
        'bad',
      );
    case 'RELEASED': {
      const how = { BAIL: 'com a fiança paga', DOUBLES: 'com uma dupla', CARD: 'usando uma carta' }[event.method];
      return line(event.playerId, `${name(event.playerId)} saiu da detenção ${how}.`, 'good');
    }
    case 'BUILT': {
      const what = event.level === 5 ? 'um hotel' : 'uma casa';
      return line(event.playerId, `${name(event.playerId)} construiu ${what} em ${title(event.propertyId)}${buildCost(event.propertyId)}.`);
    }
    case 'BUILDING_SOLD': {
      const what = event.level === economy.housesPerHotel ? 'o hotel' : 'uma casa';
      return line(event.playerId, `${name(event.playerId)} vendeu ${what} de ${title(event.propertyId)}.`);
    }
    case 'GROUP_LIQUIDATED':
      return line(
        event.playerId,
        `${name(event.playerId)} vendeu todas as construções de ${getGroup(event.groupId).name}.`,
      );
    case 'MORTGAGED':
      return line(event.playerId, `${name(event.playerId)} hipotecou ${title(event.propertyId)}.`);
    case 'REDEEMED':
      return line(event.playerId, `${name(event.playerId)} resgatou a hipoteca de ${title(event.propertyId)}.`);
    case 'AUCTION_STARTED':
      return line(null, `${title(event.propertyId)} foi a leilão.`);
    case 'BID_PLACED':
      return line(
        event.playerId,
        `${name(event.playerId)} ofereceu ${formatMoney(event.amount)} por ${title(event.propertyId)}.`,
      );
    case 'BID_PASSED':
      return line(event.playerId, `${name(event.playerId)} saiu do leilão.`);
    case 'AUCTION_WON':
      return line(
        event.playerId,
        `${name(event.playerId)} arrematou ${title(event.propertyId)} por ${formatMoney(event.amount)}. O preço de tabela é ${formatMoney(getTitle(event.propertyId).price)}.`,
      );
    case 'AUCTION_UNSOLD':
      return line(null, `Ninguém deu lance: ${title(event.propertyId)} continua livre.`);
    case 'PUT_UP_FOR_SALE':
      return line(event.playerId, `${name(event.playerId)} pôs a placa "Vende-se" em ${title(event.propertyId)}.`);
    case 'TRADE_PROPOSED': {
      const { fromId, toId } = event.trade;
      return line(fromId, `${name(fromId)} propôs a ${name(toId)}: ${describeTrade(event.trade)}.`);
    }
    case 'TRADE_ACCEPTED': {
      const { fromId, toId } = event.trade;
      return line(toId, `${name(fromId)} e ${name(toId)} fecharam negócio: ${describeTrade(event.trade)}.`);
    }
    case 'TRADE_CLOSED': {
      const { fromId, toId } = event.trade;
      const text = {
        DECLINED: `${name(toId)} recusou a proposta de ${name(fromId)}.`,
        CANCELED: `${name(fromId)} cancelou a proposta para ${name(toId)}.`,
        INVALIDATED: `A proposta de ${name(fromId)} para ${name(toId)} caiu porque a situação mudou.`,
      }[event.outcome];
      return line(event.outcome === 'DECLINED' ? toId : fromId, text);
    }
    case 'END_PROPOSED':
      return line(event.playerId, `${name(event.playerId)} propôs encerrar a partida e contar a fortuna.`);
    case 'END_ANSWERED':
      return line(event.playerId, `${name(event.playerId)} ${event.agrees ? 'concordou em encerrar' : 'prefere continuar jogando'}.`);
    case 'DEBT_PENDING': {
      const { debtorId, creditorId, amount } = event.debt;
      const to = creditorId === 'BANK' ? 'ao banco' : `a ${name(creditorId)}`;
      return line(debtorId, `${name(debtorId)} não tem saldo para pagar ${formatMoney(amount)} ${to}.`, 'bad');
    }
    case 'PLAYER_ELIMINATED': {
      const what = event.status === 'BANKRUPT' ? 'declarou falência' : 'deixou a partida';
      return line(
        event.playerId,
        `${name(event.playerId)} ${what}. Os bens foram para ${name(event.creditorId)}.`,
        'bad',
      );
    }
    case 'BOT_CONTROL':
      return line(
        event.playerId,
        event.isOn
          ? `Um bot passou a jogar por ${name(event.playerId)}, até a volta.`
          : `${name(event.playerId)} voltou e assumiu o lugar de novo.`,
      );
    default:
      // O servidor pode já ser mais novo que esta página: um evento que ela não conhece não aparece, e nada quebra.
      event satisfies Extract<GameEvent, { type: 'GAME_OVER' }>;
      if (event.type !== 'GAME_OVER') return null;
      return line(event.result.winnerId, `${name(event.result.winnerId)} venceu a partida!`, 'good');
  }
}
