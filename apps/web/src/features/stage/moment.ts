import { getCard, getGroup, getTitle, landsOfGroup, ownsGroup } from '@rota/game-engine';
import { formatMoney, type GameEvent, type GameView, type Money, type PlayerId, type PropertyId, type Trade, type TradeSide } from '@rota/shared';
import { describeEvent, listSide } from '../history/describeEvent';
import { streakEndingAt } from '../history/streakText';
import { rentReason } from '../titles/rentReason';

/** O último acontecimento da mesa, contado para quem olha a tela: quem, quanto e por quê. */
export interface Moment {
  seq: number;
  /** Quem aparece, na ordem em que o dinheiro ou o título anda. */
  actors: PlayerId[];
  title: string;
  amount: Money | null;
  /** Do ponto de vista de quem lê: entrou, saiu ou é assunto dos outros. */
  tone: 'good' | 'bad' | 'neutral';
  detail: string | null;
  /** Em uma troca, com o que cada um ficou. */
  sides: { playerId: PlayerId; text: string }[];
  /** Mexe com quem lê: fica mais tempo na tela. */
  isMine: boolean;
}

type Scene = Pick<GameView, 'players' | 'ruleset' | 'properties'>;

/** O preço de tabela e quanto se pagou a mais ou a menos, para saber na hora se foi barato. */
export function comparedToPrice(amount: Money, propertyId: PropertyId): string {
  const { price } = getTitle(propertyId);
  const percent = Math.round((Math.abs(amount - price) / price) * 100);
  const difference = percent === 0 ? 'o mesmo valor' : `${percent}% a ${amount < price ? 'menos' : 'mais'}`;
  return `Tabela: ${formatMoney(price)}, ${difference}`;
}

/** Se um destes títulos fechou um grupo para a pessoa. Lê a mesa de depois: antes de a jogada valer, não diz nada. */
function completedGroup(scene: Scene, playerId: PlayerId, ids: readonly PropertyId[]): string | null {
  for (const id of ids) {
    const title = getTitle(id);
    if (title.kind === 'LAND' && ownsGroup(scene as GameView, playerId, title.groupId)) return getGroup(title.groupId).name;
  }
  return null;
}

/** Como `momentOf`, mas uma sequência de obras, vendas ou hipotecas vira um cartão só, que cresce com ela. */
export function momentAt(history: readonly GameEvent[], event: GameEvent, scene: Scene, myId: PlayerId): Moment | null {
  const streak = streakEndingAt(history, event, scene.ruleset.economy);
  if (!streak) return momentOf(event, scene, myId);
  const { playerId, seq, deed, amount, places } = streak;
  const isMine = playerId === myId;
  const name = isMine ? 'Você' : (scene.players[playerId]?.name ?? 'Alguém');
  return { seq, actors: [playerId], title: `${name} ${deed}`, amount, tone: 'neutral', detail: places || null, sides: [], isMine };
}

/** O que mostrar em destaque, ou null para o que não muda a partida de ninguém. */
export function momentOf(event: GameEvent, scene: Scene, myId: PlayerId): Moment | null {
  const name = (id: PlayerId): string => (id === myId ? 'Você' : (scene.players[id]?.name ?? 'Alguém'));
  const other = (id: PlayerId): string => (id === myId ? 'você' : (scene.players[id]?.name ?? 'alguém'));
  const moment = (actors: PlayerId[], title: string, rest: Partial<Moment> = {}): Moment => ({
    seq: event.seq,
    actors,
    title,
    amount: null,
    tone: 'neutral',
    detail: null,
    sides: [],
    isMine: actors.includes(myId),
    ...rest,
  });
  const story = (id: PlayerId): Moment => moment([id], describeEvent(event, scene)!.text);

  switch (event.type) {
    case 'MONEY': {
      const { from, to, amount, reason, propertyId } = event;
      if (reason === 'RENT') {
        const why = rentReason(scene.ruleset.economy, event);
        return moment([from, to], `${name(from)} pagou aluguel a ${other(to)}`, {
          amount,
          tone: from === myId ? 'bad' : to === myId ? 'good' : 'neutral',
          detail: `${getTitle(propertyId!).name}${why ? `, ${why}` : ''}`,
        });
      }
      const paid = { TAX: 'na Malha Fina', BAIL: 'de fiança' }[reason as string];
      if (paid) return moment([from], `${name(from)} pagou ${paid}`, { amount, tone: from === myId ? 'bad' : 'neutral' });
      const received = { SALARY: 'o salário', BONUS: 'a restituição', SQUARE_PRIZE: 'o prêmio da Praça Livre' }[reason as string];
      return received ? moment([to], `${name(to)} recebeu ${received}`, { amount, tone: to === myId ? 'good' : 'neutral' }) : null;
    }
    case 'PROPERTY_BOUGHT':
    case 'AUCTION_WON': {
      const { playerId, propertyId } = event;
      const isAuction = event.type === 'AUCTION_WON';
      const amount = isAuction ? event.amount : event.price;
      const group = completedGroup(scene, playerId, [propertyId]);
      const compared = isAuction ? comparedToPrice(amount, propertyId) : null;
      const early = isAuction && event.isEarly ? 'Ninguém mais cobriu o lance' : null;
      return moment([playerId], `${name(playerId)} ${isAuction ? 'arrematou' : 'comprou'} ${getTitle(propertyId).name}`, {
        amount,
        detail: [compared, early, group && `Completou ${group}`].filter(Boolean).join('. ') || null,
        // Todos disputaram: o resultado interessa à mesa inteira.
        isMine: isAuction || playerId === myId,
      });
    }
    case 'TITLES_DEALT':
      // Cada um vê o que recebeu. O dos outros está no tabuleiro e no histórico.
      return event.playerId === myId ? moment([myId], `Você começa com ${listSide({ cash: 0, cardIds: [], propertyIds: event.propertyIds })}`) : null;
    case 'PARTY_STARTED':
      // Interessa à mesa inteira: qualquer um pode parar ali.
      return moment([event.playerId], `${name(event.playerId)} levou a festa para ${getTitle(event.propertyId).name}`, {
        detail: 'O aluguel dobra ali até alguém levar a festa para outro lugar',
        isMine: true,
      });
    case 'FESTIVAL_STARTED': {
      const owners = landsOfGroup(event.groupId).map(({ id }) => scene.properties[id]!.ownerId);
      return moment([], `Festa: ${getGroup(event.groupId).name}`, {
        detail: `Aluguel em dobro nesses bairros por ${event.turns} turnos`,
        isMine: owners.includes(myId),
      });
    }
    case 'AUCTION_UNSOLD':
      return moment([], describeEvent(event, scene)!.text, { detail: event.isEarly ? 'Todos saíram do leilão' : null, isMine: true });
    case 'BUILT': {
      const { playerId, propertyId, level } = event;
      const title = getTitle(propertyId);
      return moment([playerId], `${name(playerId)} construiu ${level === 5 ? 'um hotel' : 'uma casa'} em ${title.name}`, {
        amount: title.kind === 'LAND' ? title.buildCost : null,
      });
    }
    case 'PUT_UP_FOR_SALE': {
      const { playerId, propertyId } = event;
      return moment([playerId], `${name(playerId)} pôs ${getTitle(propertyId).name} à venda`, {
        detail: playerId === myId ? 'A mesa inteira vê a placa' : 'Ouve propostas: toque na casa para negociar',
        // É um recado para todos: some só depois de dar tempo de ler.
        isMine: true,
      });
    }
    case 'TRADE_ACCEPTED':
      return tradeMoment(event.trade);
    case 'TRADE_CLOSED': {
      const { fromId, toId } = event.trade;
      // A proposta que caiu vem logo depois do negócio ou da cobrança que a derrubou, e esconderia o que importa.
      if (event.outcome === 'INVALIDATED' || (fromId !== myId && toId !== myId)) return null;
      // Quem recusou ou cancelou já sabe.
      if (event.outcome === 'DECLINED' ? toId === myId : event.outcome === 'CANCELED' && fromId === myId) return null;
      const title = {
        DECLINED: `${name(toId)} recusou sua proposta`,
        CANCELED: `${name(fromId)} retirou a proposta`,
      }[event.outcome];
      return moment([event.outcome === 'DECLINED' ? toId : fromId], title, { detail: describeTerms(event.trade), isMine: true });
    }
    case 'CARD_DRAWN': {
      const card = getCard(event.cardId);
      return moment([event.playerId], `${name(event.playerId)} tirou ${card.name}`, { detail: card.text });
    }
    case 'JAILED':
    case 'JAIL_ROLL_FAILED':
    case 'RELEASED':
    case 'PURCHASE_DECLINED':
    case 'RENT_SKIPPED':
    case 'TURN_TIMED_OUT':
    case 'PLAYER_ELIMINATED':
      return story(event.playerId);
    default:
      return null;
  }

  function tradeMoment({ fromId, toId, offer, request }: Trade): Moment {
    const got = (playerId: PlayerId, side: TradeSide): string => {
      const group = completedGroup(scene, playerId, side.propertyIds);
      return `${playerId === myId ? 'Você ficou' : `${scene.players[playerId]?.name} ficou`} com ${listSide(side)}${group ? ` e completou ${group}` : ''}`;
    };
    const isMine = fromId === myId || toId === myId;
    return moment([fromId, toId], isMine ? `Negócio fechado com ${other(fromId === myId ? toId : fromId)}` : `${name(fromId)} e ${other(toId)} fecharam negócio`, {
      sides: [
        { playerId: fromId, text: got(fromId, request) },
        { playerId: toId, text: got(toId, offer) },
      ].sort((a, b) => Number(b.playerId === myId) - Number(a.playerId === myId)),
    });
  }
}

const describeTerms = ({ offer, request }: Trade): string => `${listSide(offer)} por ${listSide(request)}`;
