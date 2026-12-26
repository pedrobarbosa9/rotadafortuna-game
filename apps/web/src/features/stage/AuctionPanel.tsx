import { getTitle, getTurnActions, minimumBid, timeLeft } from '@rota/game-engine';
import { formatMoney, formatMoneyShort, type AuctionState, type Money } from '@rota/shared';
import { useState } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useAct } from '../../hooks/useAct';
import { useGame, useMyId } from '../../hooks/useGame';
import { useIsTouch } from '../../hooks/useMediaQuery';
import { useServerNow } from '../../hooks/useNow';
import { HintCard } from '../help/HintCard';
import { DeedLink } from '../titles/DeedLink';
import { GroupStatus } from '../titles/GroupStatus';
import { PanelShell } from './PanelShell';

/** Atalhos de lance: o mínimo e dois saltos maiores. */
const QUICK_RAISES = [0, 40_000, 90_000];

function Countdown({ auction }: { auction: AuctionState }) {
  const seconds = Math.ceil(timeLeft(auction.timer, useServerNow()) / 1000);
  return (
    <p
      className={`dinheiro text-2xl ${seconds <= 5 ? 'text-coral' : ''}`}
      aria-label={`${seconds} segundos restantes`}
    >
      {auction.timer.runningSince === null ? 'Pausado' : `${seconds} s`}
    </p>
  );
}

export function AuctionPanel() {
  const game = useGame();
  const myId = useMyId();
  const { send, locked } = useAct();
  const auction = game.auction!;
  const title = getTitle(auction.propertyId);
  const { highestBid } = auction;
  const leader = highestBid ? game.players[highestBid.playerId]! : null;
  const { bid, passBid } = getTurnActions(game, myId);
  const minimum = minimumBid(game);
  const me = game.players[myId];
  const cash = me?.cash ?? 0;

  return (
    <PanelShell
      title={
        <>
          Leilão: <DeedLink propertyId={auction.propertyId} />
        </>
      }
      help="leilao"
      propertyId={auction.propertyId}
    >
      {/* Fica à vista do primeiro ao último lance: é a medida de tudo o que se oferece. */}
      <div className="flex items-baseline justify-between gap-3 text-left text-sm text-tinta-media">
        <span>Preço de tabela</span>
        <span className="dinheiro text-lg text-tinta" data-preco-tabela>
          {formatMoney(title.price)}
        </span>
      </div>
      <div className="mb-2 deitado:hidden">
        <GroupStatus propertyId={auction.propertyId} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 border-y-2 border-tinta py-2 text-left deitado:py-1">
        <div className="flex flex-[1_1_8rem] items-center gap-2">
          {leader && <PawnIcon pawn={leader.pawn} color={leader.color} className="size-9" />}
          <div>
            <p className="text-sm text-tinta-media">
              {leader ? `Maior lance: ${leader.id === myId ? 'seu' : leader.name}` : 'Sem lances ainda'}
            </p>
            <p className="dinheiro text-xl">
              {highestBid ? formatMoney(highestBid.amount) : `A partir de ${formatMoney(minimum)}`}
            </p>
            {highestBid && (
              <p className={`text-xs font-semibold ${highestBid.amount > title.price ? 'text-coral' : 'text-tinta-media'}`}>
                {highestBid.amount > title.price ? 'Já passou do preço de tabela' : `${Math.round((highestBid.amount / title.price) * 100)}% do preço de tabela`}
              </p>
            )}
          </div>
        </div>
        <div className="ml-auto shrink-0 text-right leading-tight">
          <Countdown auction={auction} />
          {/* O painel pode cobrir a lista de jogadores: o que se tem para gastar precisa estar nele. */}
          {me && (
            <p className="text-xs text-tinta-media">
              Você tem <span className="dinheiro">{formatMoney(cash)}</span>
            </p>
          )}
        </div>
      </div>
      {passBid.allowed && !bid.allowed ? (
        <p className="mt-2 text-sm text-tinta-media">Seu saldo não cobre o próximo lance. A disputa segue sem você.</p>
      ) : passBid.allowed ? (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2 deitado:mt-2 deitado:grid-cols-4 mesa:flex mesa:flex-wrap mesa:justify-center">
            {QUICK_RAISES.map((raise) => minimum + raise)
              .filter((amount) => amount <= cash)
              .map((amount) => (
                <button
                  key={amount}
                  type="button"
                  className="botao botao-ouro botao-compacto toque:min-h-12 toque:text-base"
                  disabled={locked}
                  onClick={() => send({ type: 'BID', amount })}
                >
                  {formatMoneyShort(amount)}
                </button>
              ))}
            <button
              type="button"
              className="botao botao-papel botao-compacto col-span-full deitado:col-span-1"
              disabled={locked}
              onClick={() => send({ type: 'PASS_BID' })}
            >
              Sair do leilão
            </button>
          </div>
          <CustomBid minimum={minimum} cash={cash} locked={locked} onBid={(amount) => send({ type: 'BID', amount })} />
          <HintCard id="leilao" />
        </>
      ) : (
        <p className="mt-2 text-sm text-tinta-media">{me ? `${passBid.reason} Aguarde o fim da disputa.` : 'Você está assistindo à disputa.'}</p>
      )}
    </PanelShell>
  );
}

interface CustomBidProps {
  minimum: Money;
  cash: Money;
  locked: boolean;
  onBid: (amount: Money) => void;
}

function CustomBid({ minimum, cash, locked, onBid }: CustomBidProps) {
  const [thousands, setThousands] = useState('');
  const isTouch = useIsTouch();
  const amount = Math.round(Number(thousands) * 1_000);
  return (
    <form
      className="mt-2.5 flex items-center justify-center gap-2 text-sm deitado:mt-2"
      onSubmit={(event) => {
        event.preventDefault();
        onBid(amount);
        setThousands('');
        // No iPhone, tocar em um botão não tira o foco do campo: o teclado ficaria aberto sobre a mesa.
        if (isTouch && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
    >
      <label htmlFor="lance" className="font-semibold">
        Outro valor, em mil
      </label>
      <input
        id="lance"
        type="number"
        inputMode="numeric"
        min={minimum / 1_000}
        max={Math.floor(cash / 1_000)}
        value={thousands}
        onChange={(event) => setThousands(event.target.value)}
        className="campo min-h-9 w-20 py-1 toque:min-h-11 mesa:w-24"
      />
      <button
        type="submit"
        className="botao botao-papel botao-compacto"
        disabled={locked || amount < minimum || amount > cash}
      >
        Dar lance
      </button>
    </form>
  );
}
