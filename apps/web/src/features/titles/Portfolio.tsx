import { BOARD, COMPANIES, GROUPS, landsOfGroup, ownsGroup, isForSale, isInFestival, propertiesOf, rentFor } from '@rota/game-engine';
import { formatMoneyShort, type BoardSpace, type PlayerId, type PublicGameState, type Title } from '@rota/shared';
import { Buildings, buildingLabel } from '../../components/art/Buildings';
import { MotifFill } from '../../components/art/Motif';
import { GROUP_COLORS } from '../../components/art/palette';
import { CompanyIcon } from '../board/spaceIcons';

const spaceOf = (id: string): BoardSpace => BOARD.find((space) => space.id === id)!;

interface PortfolioProps {
  game: PublicGameState;
  playerId: PlayerId;
  onSelect: (space: BoardSpace) => void;
  emptyText: string;
}

/** Títulos de um jogador, agrupados por cor. Mostra também o que falta para completar cada grupo. */
export function Portfolio({ game, playerId, onSelect, emptyText }: PortfolioProps) {
  const owned = new Set(propertiesOf(game, playerId));
  if (owned.size === 0) return <p className="text-sm leading-snug text-nevoa">{emptyText}</p>;

  const groups = GROUPS.filter((group) => landsOfGroup(group.id).some((land) => owned.has(land.id)));
  const companies = COMPANIES.filter((company) => owned.has(company.id));
  return (
    <ul className="space-y-2">
      {groups.map((group) => {
        const lands = landsOfGroup(group.id);
        const count = lands.filter((land) => owned.has(land.id)).length;
        const complete = ownsGroup(game, playerId, group.id);
        return (
          <li key={group.id} className="sobre-papel overflow-hidden rounded-md bg-papel text-tinta">
            <div className="relative flex h-4 items-center" style={{ background: GROUP_COLORS[group.id] }}>
              <MotifFill groupId={group.id} />
            </div>
            <div className="flex items-baseline justify-between gap-2 px-2.5 pt-1 text-xs font-semibold text-tinta-media">
              <span>{group.name}</span>
              <span>{complete ? 'Grupo completo' : `${count} de ${lands.length}`}</span>
            </div>
            <ul className="pb-1">
              {lands
                .filter((land) => owned.has(land.id))
                .map((land) => (
                  <TitleRow key={land.id} title={land} game={game} onSelect={onSelect} />
                ))}
            </ul>
          </li>
        );
      })}
      {companies.length > 0 && (
        <li className="sobre-papel overflow-hidden rounded-md bg-papel text-tinta">
          <div className="flex items-baseline justify-between gap-2 bg-tinta px-2.5 py-0.5 text-xs font-semibold text-papel">
            <span>Empresas</span>
            <span>
              {companies.length} de {COMPANIES.length}
            </span>
          </div>
          <ul className="py-1">
            {companies.map((company) => (
              <TitleRow key={company.id} title={company} game={game} onSelect={onSelect} />
            ))}
          </ul>
        </li>
      )}
    </ul>
  );
}

/** Quanto o título rende agora, com as construções e o grupo que ele tem. A taxa das empresas multiplica os dados. */
function rentText(game: PublicGameState, { id, kind }: Title): string {
  const rent = kind === 'COMPANY' ? `${formatMoneyShort(rentFor(game, id, 1))} por ponto` : `aluguel ${formatMoneyShort(rentFor(game, id, 0))}`;
  return isInFestival(game, id) ? `${rent}, em festa` : rent;
}

function TitleRow({
  title,
  game,
  onSelect,
}: {
  title: Title;
  game: PublicGameState;
  onSelect: (space: BoardSpace) => void;
}) {
  const { level, mortgaged, ownerId } = game.properties[title.id]!;
  const isBuildable = title.kind === 'LAND' && ownerId !== null && ownsGroup(game, ownerId, title.groupId);
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(spaceOf(title.id))}
        data-acao={isBuildable ? 'BUILD' : undefined}
        className="flex min-h-8 w-full items-center toque:min-h-11 gap-2 px-2.5 py-0.5 text-left leading-tight font-semibold hover:bg-papel-sombra"
      >
        {title.kind === 'COMPANY' && <CompanyIcon id={title.id} className="size-4 shrink-0" />}
        <span className={`flex-1 ${mortgaged ? 'opacity-70' : ''}`}>
          {title.name}
          {!mortgaged && <span className="block text-xs text-tinta-media">{rentText(game, title)}</span>}
        </span>
        {isForSale(game, title.id) && <span className="rounded-sm border border-tinta px-1.5 text-xs font-bold">Vende-se</span>}
        {mortgaged && <span className="rounded-sm bg-coral px-1.5 text-xs font-bold text-white">Hipotecado</span>}
        {level > 0 && (
          <span className="flex shrink-0" aria-label={buildingLabel(level)}>
            <Buildings level={level} size="1.05rem" />
          </span>
        )}
      </button>
    </li>
  );
}
