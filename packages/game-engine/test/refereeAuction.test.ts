import { CLASSIC } from '../src';
import { judgeRules } from './refereeMatch';

judgeRules('Clássica com leilão', { ...CLASSIC.rules, auctionOnDecline: true }, [
  'MONEY:AUCTION', 'AUCTION_WON', 'AUCTION_UNSOLD', 'leilão acabou porque faltou saldo aos demais',
]);
