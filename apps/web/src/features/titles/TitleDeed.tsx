import {
  BOARD,
  activeCompanyCount,
  companyMultiplier,
  getGroup,
  getPlayer,
  getTitle,
  hasActiveMonopoly,
  isForSale,
  isInFestival,
  mortgageValue,
  redeemCost,
  rentFor,
  rentTable,
} from '@rota/game-engine';
import { formatMoney, type CompanyTitle, type GameView, type LandTitle, type PropertyId } from '@rota/shared';
import { Tag } from 'lucide-react';
import { buildingLabel } from '../../components/art/Buildings';
import { LandmarkArt } from '../../components/art/landmarks';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS } from '../../components/art/palette';
import { CompanyIcon } from '../board/spaceIcons';
import { TopicHelp } from '../help/TopicHelp';
import { FULL_GROUP, rentLevelLabel } from './rentReason';

const capitalize = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

interface Row {
  label: string;
  value: string;
  current: boolean;
}

function landRows(state: GameView, title: LandTitle): Row[] {
  const { ownerId, level, mortgaged } = state.properties[title.id]!;
  const charging = ownerId !== null && !mortgaged;
  const monopoly = charging && hasActiveMonopoly(state, ownerId, title.groupId);
  const { basic, fullGroup, built } = rentTable(title, state.ruleset.economy);
  const doubles = fullGroup > basic;
  return [
    { label: 'Aluguel básico', value: formatMoney(basic), current: charging && level === 0 && !(doubles && monopoly) },
    ...(doubles
      ? [{ label: capitalize(FULL_GROUP), value: formatMoney(fullGroup), current: charging && level === 0 && monopoly }]
      : []),
    ...built.map((item) => ({
      label: capitalize(rentLevelLabel(item.level)),
      value: formatMoney(item.rent),
      current: charging && level === item.level,
    })),
  ];
}

function companyRows(state: GameView, title: CompanyTitle): Row[] {
  const { ownerId, mortgaged } = state.properties[title.id]!;
  const owned = ownerId && !mortgaged ? activeCompanyCount(state, ownerId) : 0;
  return state.ruleset.economy.companyMultipliers.map((_, i) => ({
    label: i === 0 ? 'Com 1 empresa' : `Com ${i + 1} empresas`,
    value: `${formatMoney(title.feePerPoint * companyMultiplier(state, i + 1))} por ponto`,
    current: owned === i + 1,
  }));
}

function DeedHeader({ propertyId, compact }: { propertyId: PropertyId; compact: boolean }) {
  const title = getTitle(propertyId);
  const registry = BOARD.find((space) => space.id === propertyId)!.position;
  const padding = compact ? 'px-3 py-2' : 'px-5 pt-5 pb-4';
  const name = <p className={`${compact ? 'text-lg' : 'text-2xl'} leading-tight font-extrabold`}>{title.name}</p>;

  if (title.kind === 'COMPANY') {
    return (
      <header className={`flex items-center gap-3 bg-tinta text-papel ${padding}`}>
        <CompanyIcon id={title.id} className={compact ? 'size-7' : 'size-10'} strokeWidth={1.8} />
        <div>
          {name}
          <p className="text-sm text-nevoa">{title.sector}</p>
        </div>
      </header>
    );
  }
  return (
    <header className="relative overflow-hidden" style={{ background: GROUP_COLORS[title.groupId] }}>
      <MotifFill groupId={title.groupId} opacity={0.3} scale={compact ? 1.6 : 2.2} />
      {/* À esquerda do botão de fechar, que taparia os mais altos. Com um nome comprido, a placa passa na frente. */}
      <LandmarkArt groupId={title.groupId} className={`absolute bottom-0 ${compact ? 'right-2 h-12 w-16' : 'right-18 h-24 w-24'}`} />
      <div className={`relative flex flex-col justify-end ${compact ? 'p-2' : 'min-h-30 p-4'}`}>
        <div className={`w-fit max-w-[78%] rounded-md bg-papel ${compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'}`}>
          {name}
          <p className="text-sm text-tinta-media">
            {title.city}, {title.state}
            {!compact && `. Matrícula ${String(registry).padStart(2, '0')}`}
          </p>
        </div>
      </div>
    </header>
  );
}

/** Escritura digital: tudo que se precisa saber de um título, com a linha de aluguel vigente marcada. */
export function TitleDeed({
  state,
  propertyId,
  compact = false,
}: {
  state: GameView;
  propertyId: PropertyId;
  compact?: boolean;
}) {
  const title = getTitle(propertyId);
  const property = state.properties[propertyId]!;
  const owner = property.ownerId ? getPlayer(state, property.ownerId) : null;
  const rows = title.kind === 'LAND' ? landRows(state, title) : companyRows(state, title);

  return (
    <article className="overflow-hidden bg-papel text-tinta">
      <DeedHeader propertyId={propertyId} compact={compact} />
      <div className={compact ? 'px-3 py-2 text-[0.85rem]' : 'px-5 py-4'}>
        {!compact && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold">
              {owner ? (
                <>
                  <PawnIcon pawn={owner.pawn} color={owner.color} className="size-8" />
                  {owner.name}
                </>
              ) : (
                'Sem dono'
              )}
            </p>
            <p className="flex items-center gap-1 text-sm font-semibold text-tinta-media">
              {title.kind === 'LAND' ? `Grupo ${getGroup(title.groupId).name}` : 'Empresa'}
              {title.kind === 'LAND' && owner ? `, ${buildingLabel(property.level)}` : ''}
              <TopicHelp topic="escritura" className="-my-2 -mr-2" />
            </p>
          </div>
        )}
        {property.mortgaged && (
          <p className="mb-3 border-2 border-coral px-3 py-2 text-center leading-snug font-bold text-coral">
            Hipotecado: não cobra aluguel até o resgate.
          </p>
        )}
        {owner && isForSale(state, propertyId) && (
          <p className="mb-3 flex items-center justify-center gap-2 border-2 border-tinta px-3 py-2 leading-snug font-bold">
            <Tag className="size-4 shrink-0" aria-hidden="true" />
            Vende-se: {owner.name} ouve propostas.
          </p>
        )}
        {isInFestival(state, propertyId) && !property.mortgaged && <FestivalNote state={state} propertyId={propertyId} />}
        <dl>
          {rows.map(({ label, value, current }) => (
            <div
              key={label}
              className={`flex justify-between gap-3 ${compact ? 'py-px' : 'py-1'} ${
                current ? '-mx-2 rounded bg-ouro px-2 font-bold' : ''
              }`}
            >
              <dt>{label}</dt>
              <dd className="dinheiro">{value}</dd>
            </div>
          ))}
        </dl>
        {title.kind === 'COMPANY' && (
          <p className="mt-1 text-sm text-tinta-media">O aluguel é a soma dos dois dados vezes a taxa por ponto.</p>
        )}
        {compact ? (
          title.kind === 'LAND' && (
            <dl className="mt-1.5 flex justify-between gap-3 border-t-2 border-tinta pt-1.5">
              <dt>Construir</dt>
              <dd className="dinheiro">{formatMoney(title.buildCost)}</dd>
            </dl>
          )
        ) : (
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 border-t-2 border-tinta pt-2 text-[0.95rem]">
            <Fact label="Compra" value={formatMoney(title.price)} />
            {title.kind === 'LAND' && <Fact label="Construir" value={formatMoney(title.buildCost)} />}
            <Fact label="Hipoteca" value={formatMoney(mortgageValue(state, propertyId))} />
            <Fact label="Resgate" value={formatMoney(redeemCost(state, propertyId))} />
          </dl>
        )}
      </div>
    </article>
  );
}

/** A lista mostra os valores de sempre. Aqui vai o que se cobra agora, para ninguém ter de fazer a conta. */
function FestivalNote({ state, propertyId }: { state: GameView; propertyId: PropertyId }) {
  const rent = rentFor(state, propertyId, 0);
  return (
    <p className="mb-3 rounded-md bg-ouro/40 px-3 py-2 text-center leading-snug font-bold">
      Em festa: aluguel em dobro
      {rent > 0 && (
        <>
          , <span className="dinheiro">{formatMoney(rent)}</span>
        </>
      )}
      .
    </p>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-tinta-media">{label}</dt>
      <dd className="dinheiro">{value}</dd>
    </div>
  );
}
