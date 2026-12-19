import type { CompanyTitle, LandTitle, PropertyGroup, PropertyId, Title } from '@rota/shared';

/** Oito grupos, do mais barato ao mais valorizado. O motivo gráfico identifica o grupo sem depender da cor. */
export const GROUPS: readonly PropertyGroup[] = [
  { id: 'belem', name: 'Belém', motif: 'Grega' },
  { id: 'salvador', name: 'Salvador', motif: 'Fitas' },
  { id: 'recife-olinda', name: 'Recife e Olinda', motif: 'Frevo' },
  { id: 'fortaleza-natal', name: 'Fortaleza e Natal', motif: 'Dunas' },
  { id: 'belo-horizonte', name: 'Belo Horizonte', motif: 'Arcos' },
  { id: 'sul', name: 'Curitiba e Porto Alegre', motif: 'Pinhão' },
  { id: 'rio-sp', name: 'Rio e São Paulo', motif: 'Ondas' },
  { id: 'brasilia', name: 'Brasília', motif: 'Azulejo' },
];

type LandRow = [
  id: PropertyId,
  name: string,
  city: string,
  state: string,
  price: number,
  rents: [number, number, number, number, number, number],
];

/** Valores em milhares de CR$, para a curva ficar legível em uma tabela. */
const LAND_TABLE: { groupId: string; buildCost: number; lands: LandRow[] }[] = [
  {
    groupId: 'belem',
    buildCost: 50,
    lands: [
      ['cidade-velha', 'Cidade Velha', 'Belém', 'PA', 70, [5, 25, 70, 170, 220, 280]],
      ['umarizal', 'Umarizal', 'Belém', 'PA', 90, [7, 32, 90, 210, 275, 340]],
    ],
  },
  {
    groupId: 'salvador',
    buildCost: 60,
    lands: [
      ['pelourinho', 'Pelourinho', 'Salvador', 'BA', 110, [9, 45, 125, 290, 380, 480]],
      ['rio-vermelho', 'Rio Vermelho', 'Salvador', 'BA', 120, [10, 50, 135, 305, 400, 500]],
      ['barra', 'Barra', 'Salvador', 'BA', 140, [12, 60, 160, 355, 465, 580]],
    ],
  },
  {
    groupId: 'recife-olinda',
    buildCost: 90,
    lands: [
      ['recife-antigo', 'Recife Antigo', 'Recife', 'PE', 150, [13, 65, 180, 400, 520, 650]],
      ['alto-da-se', 'Alto da Sé', 'Olinda', 'PE', 160, [14, 70, 190, 420, 545, 680]],
      ['boa-viagem', 'Boa Viagem', 'Recife', 'PE', 180, [17, 80, 215, 470, 610, 760]],
    ],
  },
  {
    groupId: 'fortaleza-natal',
    buildCost: 110,
    lands: [
      ['praia-de-iracema', 'Praia de Iracema', 'Fortaleza', 'CE', 190, [18, 90, 240, 515, 665, 820]],
      ['ponta-negra', 'Ponta Negra', 'Natal', 'RN', 200, [19, 95, 250, 535, 690, 850]],
      ['meireles', 'Meireles', 'Fortaleza', 'CE', 220, [22, 105, 280, 590, 755, 930]],
    ],
  },
  {
    groupId: 'belo-horizonte',
    buildCost: 140,
    lands: [
      ['santa-tereza', 'Santa Tereza', 'Belo Horizonte', 'MG', 230, [23, 115, 305, 630, 800, 980]],
      ['pampulha', 'Pampulha', 'Belo Horizonte', 'MG', 240, [25, 120, 320, 655, 830, 1010]],
      ['savassi', 'Savassi', 'Belo Horizonte', 'MG', 260, [28, 130, 345, 705, 890, 1080]],
    ],
  },
  {
    groupId: 'sul',
    buildCost: 160,
    lands: [
      ['largo-da-ordem', 'Largo da Ordem', 'Curitiba', 'PR', 270, [29, 135, 365, 735, 925, 1120]],
      ['bom-fim', 'Bom Fim', 'Porto Alegre', 'RS', 280, [31, 140, 380, 760, 955, 1150]],
      ['batel', 'Batel', 'Curitiba', 'PR', 300, [34, 155, 410, 815, 1015, 1220]],
      ['moinhos-de-vento', 'Moinhos de Vento', 'Porto Alegre', 'RS', 320, [37, 170, 440, 870, 1085, 1300]],
    ],
  },
  {
    groupId: 'rio-sp',
    buildCost: 190,
    lands: [
      ['vila-madalena', 'Vila Madalena', 'São Paulo', 'SP', 340, [40, 185, 490, 950, 1180, 1400]],
      ['urca', 'Urca', 'Rio de Janeiro', 'RJ', 360, [44, 200, 530, 1020, 1270, 1500]],
    ],
  },
  {
    groupId: 'brasilia',
    buildCost: 220,
    lands: [
      ['asa-sul', 'Asa Sul', 'Brasília', 'DF', 380, [48, 220, 580, 1130, 1400, 1650]],
      ['lago-sul', 'Lago Sul', 'Brasília', 'DF', 420, [58, 260, 700, 1370, 1700, 2000]],
    ],
  },
];

export const LANDS: readonly LandTitle[] = LAND_TABLE.flatMap(({ groupId, buildCost, lands }) =>
  lands.map(([id, name, city, state, price, rents]): LandTitle => ({
    kind: 'LAND',
    id,
    name,
    city,
    state,
    groupId,
    price: price * 1_000,
    rents: rents.map((value) => value * 1_000) as unknown as LandTitle['rents'],
    buildCost: buildCost * 1_000,
  })),
);

/** Empresas fictícias batizadas com figuras do folclore brasileiro. */
export const COMPANIES: readonly CompanyTitle[] = [
  { kind: 'COMPANY', id: 'saci', name: 'Saci Mobilidade', sector: 'Mobilidade urbana', price: 160_000, feePerPoint: 2_500 },
  { kind: 'COMPANY', id: 'boitata', name: 'Boitatá Energia', sector: 'Energia', price: 170_000, feePerPoint: 2_700 },
  { kind: 'COMPANY', id: 'uirapuru', name: 'Uirapuru Telecom', sector: 'Telecomunicações', price: 180_000, feePerPoint: 2_900 },
  { kind: 'COMPANY', id: 'iara', name: 'Iara Saneamento', sector: 'Saneamento', price: 190_000, feePerPoint: 3_100 },
  { kind: 'COMPANY', id: 'boto', name: 'Boto Turismo', sector: 'Turismo', price: 200_000, feePerPoint: 3_300 },
  { kind: 'COMPANY', id: 'curupira', name: 'Curupira Logística', sector: 'Logística', price: 210_000, feePerPoint: 3_500 },
];

export const TITLES: readonly Title[] = [...LANDS, ...COMPANIES];

const titleById = new Map<PropertyId, Title>(TITLES.map((title) => [title.id, title]));

export function findTitle(id: PropertyId): Title | undefined {
  return titleById.get(id);
}

export function getTitle(id: PropertyId): Title {
  const title = titleById.get(id);
  if (!title) throw new Error(`Título desconhecido: ${id}`);
  return title;
}

export function getGroup(id: string): PropertyGroup {
  const group = GROUPS.find((candidate) => candidate.id === id);
  if (!group) throw new Error(`Grupo desconhecido: ${id}`);
  return group;
}

const landsByGroup = new Map<string, LandTitle[]>(
  GROUPS.map((group) => [group.id, LANDS.filter((land) => land.groupId === group.id)]),
);

export function landsOfGroup(groupId: string): readonly LandTitle[] {
  return landsByGroup.get(groupId) ?? [];
}
