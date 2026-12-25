# Economia

Todos os valores vivem em dados, nunca em componentes ou regras:

- Parâmetros gerais: `packages/game-engine/src/data/rulesets.ts`
- Preços e aluguéis: `packages/game-engine/src/data/titles.ts`
- Cartas: `packages/game-engine/src/data/cards.ts`

Cada partida guarda uma cópia dos parâmetros gerais no próprio estado. Mudar o arquivo afeta só as próximas partidas.

## Princípios

1. **Inteiros.** Dinheiro é sempre inteiro em CR$. Percentuais usam `percentOf`, que arredonda para baixo.
2. **Conservação.** `banco + jogadores = reserva + emissão`. Toda movimentação passa por `Draft.transfer`.
3. **O banco não quebra.** Se a reserva acabar, ele emite a diferença e registra em `bank.issued`.
4. **Curva progressiva.** Preço, custo de construção e todos os níveis de aluguel crescem ao longo do tabuleiro. Um teste garante isso.

## Como a curva foi pensada

- O dinheiro inicial compra de 5 a 8 títulos medianos: dá para disputar um ou dois grupos, não todos.
- O aluguel básico vai de 7% a 14% do preço. Sozinho não derruba ninguém; serve de pressão.
- O salto forte está na terceira casa. É ali que um grupo passa a decidir a partida.
- O salário é baixo perto dos aluguéis construídos, para que dar voltas não sustente quem não investe.
- Empresas rendem pouco isoladas e muito em conjunto (multiplicador 10 com as seis), o que valoriza a negociação.

## Equilíbrio medido

`npm run simulate -- 150` roda partidas completas entre bots. Com 150 por linha, diferenças de até uns 8 pontos entre assentos são ruído. As tabelas abaixo têm 2.000 partidas por linha, de 21/12/2026, e nelas o ruído é de uns 2 pontos.

**Com leilão, até restar um:**

| Jogadores | Partidas que terminam | Turnos (mediana) | Vitórias por assento |
| --- | --- | --- | --- |
| 2 | 100% | 167 | 50% 50% |
| 3 | 100% | 222 | 36% 33% 31% |
| 4 | 99% | 240 | 26% 26% 26% 22% |
| 5 | 97% | 264 | 21% 22% 19% 20% 17% |
| 6 | 92% | 286 | 18% 18% 16% 16% 16% 16% |

Começar ajuda pouco, e quase nada a partir de quatro. Os 57% a 43% que esta página já mostrou para dois jogadores eram ruído de uma amostra pequena.

**Com relógio, a ordem pesa.** Seis jogadores, mesa Clássica:

| Duração | Vitórias por assento, do 1º ao 6º | Títulos no fim, do 1º ao 6º |
| --- | --- | --- |
| 20 min | 25% 21% 18% 13% 12% 11% | 4,1 a 3,1 |
| 30 min | 23% 20% 18% 15% 13% 12% | 4,7 a 3,6 |
| 60 min | 22% 19% 18% 15% 15% 12% | 5,2 a 4,0 |
| 120 min | 18% 19% 17% 16% 17% 15% | 5,0 a 4,0 |

- **A causa são os títulos livres.** Quem joga antes chega primeiro a eles. Todos têm o mesmo número de turnos, e terminar a rodada antes de encerrar não muda nada: o resultado é idêntico.
- **Partida mais longa dilui a vantagem**, porque negócios e aluguéis passam a pesar mais. Sem relógio ela quase some.
- Com 4 jogadores em 30 minutos é 31% 27% 24% 18%; com 3, 39% 33% 28%. O leilão não muda o quadro.
- **Não foi corrigida:** é uma mudança de valores. Na simulação, começar com CR$ 20.000 a mais por posição (o 6º com CR$ 1.600.000) leva os seis a 18% 17% 18% 15% 17% 15% em 30 minutos.

**Leilão.** Com bots que recusam metade das compras, uma partida de 60 minutos tem uns 15 leilões, com 20 lances na mediana e 42 no máximo. Eles disputam até o preço de tabela, então isto mede a duração, e não quanto as pessoas pagariam.

Limites:

- As partidas que não terminam em 3.000 turnos são impasses em que ninguém completa grupos: os bots negociam mal. Pessoas tendem a destravar isso conversando, e a opção com tempo existe para quem quer garantia de fim. Sem ela, a mesa ainda pode encerrar por acordo.
- Os bots são razoáveis, não bons. A simulação detecta desequilíbrio grosseiro; o ajuste fino depende de partidas reais.

## Meta de patrimônio

Medida em 24/12/2026, em 2.000 partidas por célula: a mediana de turnos e, entre parênteses, quanto isso dá a 25 segundos por turno.

| Mesa | Meta | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- |
| Clássica | 150% | 67 (28 min) | 82 (34 min) | 92 (38 min) | 102 (43 min) | 107 (45 min) |
| Clássica | 200% | 128 (53 min) | 146 (61 min) | 153 (64 min) | 159 (66 min) | 168 (70 min) |
| Clássica | 300% | 200 (83 min) | 202 (84 min) | 203 (85 min) | 207 (86 min) | 218 (91 min) |
| Rápida, sem relógio | 150% | 18 (8 min) | 29 (12 min) | 43 (18 min) | 64 (27 min) | 89 (37 min) |
| Rápida, sem relógio | 200% | 26 (11 min) | 44 (18 min) | 75 (31 min) | 133 (55 min) | 178 (74 min) |
| Rápida, sem relógio | 300% | 48 (20 min) | 101 (42 min) | 185 (77 min) | 245 (102 min) | 266 (111 min) |
| Maratona, sem relógio | 150% | 75 (31 min) | 87 (36 min) | 99 (41 min) | 115 (48 min) | 130 (54 min) |
| Maratona, sem relógio | 200% | 131 (55 min) | 135 (56 min) | 145 (60 min) | 177 (74 min) | 227 (95 min) |
| Maratona, sem relógio | 300% | 167 (70 min) | 175 (73 min) | 190 (79 min) | 239 (100 min) | 415 (173 min) |

- **Toda partida termina**, inclusive as de seis que, até restar um, empacavam em 9% das vezes. Quem não completa grupo ainda junta aluguéis e salários.
- **A ordem pesa menos que com relógio.** Na Clássica com seis pessoas, a meta de 200% dá 19% 19% 17% 15% 16% 14% do 1º ao 6º assento; 60 minutos de relógio, que é mais ou menos a mesma duração, dão 22% 19% 18% 15% 15% 12%.
- **Quase ninguém quebra** com 150% e 200%: a corrida acaba antes das falências. Com 300%, há perto de uma por partida na Clássica.
- **As porcentagens** saíram de uma primeira medida com 150%, 200%, 250%, 300% e 400%. A de 250% ficava perto demais das vizinhas. A de 400% não chegava a ninguém em quatro de cada cinco partidas de três pessoas, e com duas quase nunca.
- **Em porcentagem, e não em dinheiro**, a meta acompanha o dinheiro inicial. CR$ 3.000.000 fixos seriam o dobro do que se tem no começo da Clássica, e só um quinto a mais em uma mesa que comece com CR$ 2.500.000.

## Presets

Medidos em 24/12/2026 com os mesmos bots para todos, em **10 mil partidas por conjunto**: 2.000 para cada número de jogadores, cada conjunto com a duração que ele sugere. O ruído é de uns 2 pontos por assento.

**Clássica**, sem leilão e até restar um:

| Jogadores | Terminam | Turnos (mediana) | Vitórias por assento |
| --- | --- | --- | --- |
| 2 | 100% | 212 | 51% 49% |
| 3 | 100% | 228 | 37% 33% 30% |
| 4 | 99% | 244 | 26% 25% 25% 23% |
| 5 | 97% | 263 | 21% 21% 19% 20% 19% |
| 6 | 91% | 290 | 18% 18% 16% 15% 17% 15% |

**Rápida**, com leilão e 30 minutos:

| Jogadores | Vitórias por assento | Títulos livres no fim |
| --- | --- | --- |
| 2 | 49% 51% | 3,3 |
| 3 | 31% 34% 36% | 3,2 |
| 4 | 26% 26% 24% 24% | 3,0 |
| 5 | 22% 20% 21% 19% 18% | 3,0 |
| 6 | 20% 19% 18% 14% 15% 14% | 2,9 |

**Maratona**, com 2 horas:

| Jogadores | Vitórias por assento | Falências por partida | Títulos livres no fim |
| --- | --- | --- | --- |
| 2 | 52% 48% | 1,0 | 3,1 |
| 3 | 36% 34% 31% | 1,8 | 1,2 |
| 4 | 26% 26% 25% 22% | 2,2 | 0,5 |
| 5 | 24% 22% 19% 19% 16% | 2,0 | 0,2 |
| 6 | 21% 19% 17% 16% 16% 11% | 1,7 | 0,1 |

**A vantagem de quem começa** é pequena em todos, e nenhum valor foi mudado por causa dela:

- Na Clássica sem relógio, é de até 7 pontos entre o primeiro e o último com três jogadores, e de uns 3 daí para cima.
- Na Rápida, o leilão distribui os títulos cedo: a diferença é de 6 pontos entre seis, contra 11 da Clássica com os mesmos 30 minutos. Com três, quem joga por último até leva uma vantagem pequena.
- Na Maratona com seis, é de 10 pontos, e metade dela é só do sexto, que vence 11% das vezes. A Clássica com a mesma duração tem 3. O motivo provável é todos terem dinheiro para comprar cada título em que param, e então chegar antes vale mais. Isso não foi testado à parte.

Na Rápida quase ninguém quebra: a partida se decide por patrimônio. Sem relógio ela **não** é rápida: menos dinheiro também adia as construções, e em 300 partidas de seis jogadores a mediana foi de 368 turnos, contra 290 da Clássica. É a duração de 30 minutos que a torna rápida.

**Por que a Maratona não tem mais dinheiro.** A primeira ideia era CR$ 2.500.000 com salário de CR$ 150.000. Partidas que terminam, sem relógio, em 300 por linha (150 na última coluna):

| Jogadores | 2.500.000 e 150.000 (antes) | 2.000.000 e 120.000 (depois) |
| --- | --- | --- |
| 2 | 98% | 100% |
| 3 | 72% | 96% |
| 4 | 51% | 84% |
| 5 | 43% | 67% |
| 6 | 29% | 45% |

- Dinheiro demais compra um título de cada cor para cada um e paga qualquer aluguel sem construção: ninguém completa grupo e ninguém quebra. O salário pesa menos que o dinheiro inicial: baixar só ele para 120.000 levou os seis de 29% para 35%.
- Mesmo assim a Maratona sem relógio pode não acabar. Por isso ela já vem com 2 horas, e a descrição na tela avisa.
- Os bots negociam mal, e é a negociação que desfaz esse impasse. Entre pessoas a diferença deve ser menor, mas isso não foi medido.

`npm run simulate -- 300 --preset maratona --rules '{"salary":100000}'` experimenta uma troca sem mexer no código.

### Limites de cada parâmetro

O servidor recusa o que estiver fora. Os números estão na tabela gerada mais abaixo; os motivos:

| Parâmetro | Por que não menos | Por que não mais |
| --- | --- | --- |
| Dinheiro inicial | CR$ 500.000 compra um título médio e ainda paga aluguéis básicos | Quatro milhões já compram quase todo o tabuleiro entre dois |
| Salário | Sem salário nenhum, um começo ruim não teria volta | CR$ 400.000 paga quase qualquer aluguel sem hotel |
| Fiança | De graça, a detenção não custaria nada | Seis salários bastam para ninguém pagar por vontade |
| Primeira decisão | É o mínimo que as outras decisões já têm | Três minutos por turno, entre seis, são 18 por rodada |
| Leilão | Abaixo de 15 segundos vence a conexão, e não a vontade | Um minuto por título recusado para a mesa |
| Aluguel do hotel | O hotel renderia menos que quatro casas | No dobro, uma parada nos bairros mais caros já quebra quase todos |

## O peso de cada carta

A mesma mesa Clássica de quatro pessoas, sem relógio, com uma carta a menos no baralho por vez. São 600 partidas por linha, de 24/12/2026.

**Nenhuma carta decide a partida.** Tirar qualquer uma muda a mediana em no máximo 7 turnos, de 241, e a vitória de cada assento em no máximo 4 pontos. As duas diferenças cabem no ruído de uma amostra deste tamanho. Nem as que se destacariam pelo valor (Aplicativo no ar, CR$ 150.000) ou pelo efeito (Contrato suspeito, Temporal de verão) aparecem. Nenhuma foi mudada.

O que esta conta não vê: a graça de uma carta, e o efeito dela em uma partida específica. Ela só diz que o baralho não tem uma peça desequilibrada.

<details>
<summary>As 32 cartas</summary>

| Sem a carta | Turnos (mediana) | Terminam | Vitórias por assento |
| --- | --- | --- | --- |
| *nenhuma (referência)* | 241 | 98% | 29% 25% 24% 23% |
| Edital aprovado | 245 | 99% | 27% 27% 24% 22% |
| Safra recorde | 246 | 99% | 27% 27% 23% 23% |
| Pastel esgotado | 240 | 99% | 27% 26% 25% 22% |
| Aplicativo no ar | 244 | 100% | 30% 24% 23% 22% |
| Cristaleira da avó | 242 | 99% | 28% 24% 26% 22% |
| Mutirão do bairro | 234 | 99% | 26% 25% 26% 23% |
| Troco esquecido | 241 | 99% | 29% 23% 26% 22% |
| Vaquinha da laje | 234 | 100% | 27% 26% 25% 21% |
| Bolão da firma | 245 | 99% | 28% 24% 24% 23% |
| Roda de samba | 241 | 99% | 26% 28% 23% 23% |
| Feriadão na praia | 242 | 99% | 27% 27% 24% 22% |
| Convite para a capital | 243 | 100% | 26% 26% 27% 21% |
| Vento a favor | 240 | 100% | 27% 27% 22% 24% |
| Visita técnica | 246 | 99% | 29% 24% 24% 23% |
| Terreno alugado | 240 | 99% | 25% 27% 24% 24% |
| Habeas corpus | 244 | 100% | 28% 25% 26% 22% |
| Infiltração no teto | 241 | 99% | 31% 26% 21% 21% |
| Obra embargada | 242 | 99% | 29% 23% 26% 22% |
| Iluminação pública | 236 | 99% | 30% 25% 23% 22% |
| Celular no mar | 240 | 99% | 30% 23% 24% 23% |
| Boleto vencido | 240 | 98% | 30% 25% 22% 22% |
| Mudança atrapalhada | 240 | 99% | 29% 25% 25% 21% |
| Apagão no condomínio | 240 | 99% | 30% 26% 23% 21% |
| Rodada por sua conta | 239 | 98% | 29% 26% 24% 21% |
| Churrasco de última hora | 241 | 99% | 28% 26% 25% 21% |
| Temporal de verão | 240 | 99% | 30% 24% 25% 22% |
| Vistoria da fachada | 240 | 99% | 28% 24% 25% 22% |
| Rua interditada | 246 | 99% | 27% 29% 23% 22% |
| Chave esquecida | 240 | 99% | 28% 27% 22% 23% |
| Bagagem extraviada | 243 | 99% | 28% 24% 27% 21% |
| Contrato suspeito | 242 | 99% | 29% 26% 24% 21% |
| Prima advogada | 240 | 99% | 29% 26% 24% 21% |

</details>

`npm run simulate -- 600 --preset classica --players 4 --without all` refaz a tabela.

## Partidas de verdade

`npm run db:stats` resume as partidas terminadas que estão no banco: tempo jogado, turnos, primeiro grupo completo, negócios, falências e vitórias por ordem de jogada. Compare com as tabelas acima antes de mudar um valor.

- As partidas somem do banco com a limpeza, então anote o resultado de vez em quando.
- Pausas de mais de 3 minutos entre duas jogadas contam como 3.
- Partidas com bot aparecem à parte. A exceção é a do bot que foi tirado da sala antes de uma revanche: ele some do banco, e a partida conta como só de pessoas. `--json` dá os mesmos números para outro programa ler.
- Com menos de umas 30 partidas do mesmo tipo, as vitórias por assento não dizem nada.

## Como mexer nos valores

1. Altere os dados.
2. Rode `npm test`: os testes de dados verificam a curva, os inteiros e se o texto de cada carta bate com o efeito.
3. Rode `npm run simulate -- 150` e compare com a tabela acima.
4. Rode `npm run docs:economy` para atualizar as tabelas abaixo.

## Tabelas

<!-- tabelas:inicio (geradas por npm run docs:economy) -->

### Conjuntos de regras e limites (CR$)

| Parâmetro | Clássica | Rápida | Maratona | Limites |
| --- | --- | --- | --- | --- |
| Dinheiro inicial | 1.500.000 | 1.000.000 | 2.000.000 | 500.000 a 4.000.000, de 50.000 em 50.000 |
| Salário no Início | 100.000 | 70.000 | 120.000 | 20.000 a 400.000, de 10.000 em 10.000 |
| Fiança | 50.000 | 50.000 | 50.000 | 10.000 a 300.000, de 10.000 em 10.000 |
| Primeira decisão do turno, com relógio | 90 s | 45 s | 150 s | 30 s a 180 s, de 5 s em 5 s |
| Leilão do título recusado | não | sim | não | sim ou não |
| Duração do leilão | 20 s | 15 s | 20 s | 15 s a 60 s, de 5 s em 5 s |
| Grupo completo dobra o aluguel do terreno vazio | sim | sim | sim | sim ou não |
| Onde construir | grupo completo | grupo completo | grupo completo | grupo completo, também onde parar, qualquer terreno seu |
| Prêmio na Praça Livre | não | não | não | sim ou não |
| Casas antes do hotel | 4 | 4 | 4 | 3 ou 4 |
| Aluguel do hotel, sobre o da escritura | 100% | 100% | 100% | 100% a 200%, de 25% em 25% |
| Seguir sem quem está parado, sem relógio | sim | sim | sim | sim ou não |
| Duração sugerida | até restar um | 30 min | 120 min | até restar um, ou 20, 30, 45, 60, 90, 120 min |
| Meta de patrimônio | sem meta | sem meta | sem meta | sem meta, ou 150%, 200%, 300% do dinheiro inicial |

### Parâmetros iguais em todas as mesas (CR$)

| Parâmetro | Valor |
| --- | --- |
| Reserva total do banco | 40.000.000 |
| Malha Fina (imposto) | 120.000 |
| Restituição (bônus) | 80.000 |
| Hipoteca | 50% do preço |
| Juros do resgate | 20% da hipoteca |
| Taxa de cartório na negociação de hipotecados | 10% da hipoteca |
| Venda de construções | 50% do custo |
| Multiplicador de empresas (1 a 6) | 1, 2, 3, 5, 7, 10 |
| Estoque de casas e hotéis | 48 e 12 |
| Lance inicial e incremento | 10.000 e 10.000 |

### Propriedades (em milhares de CR$)

| Grupo | Propriedade | Preço | Construir | Básico | 1 casa | 2 casas | 3 casas | 4 casas | Hotel |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Belém | Cidade Velha | 70 | 50 | 5 | 25 | 70 | 170 | 220 | 280 |
| Belém | Umarizal | 90 | 50 | 7 | 32 | 90 | 210 | 275 | 340 |
| Salvador | Pelourinho | 110 | 60 | 9 | 45 | 125 | 290 | 380 | 480 |
| Salvador | Rio Vermelho | 120 | 60 | 10 | 50 | 135 | 305 | 400 | 500 |
| Salvador | Barra | 140 | 60 | 12 | 60 | 160 | 355 | 465 | 580 |
| Recife e Olinda | Recife Antigo | 150 | 90 | 13 | 65 | 180 | 400 | 520 | 650 |
| Recife e Olinda | Alto da Sé | 160 | 90 | 14 | 70 | 190 | 420 | 545 | 680 |
| Recife e Olinda | Boa Viagem | 180 | 90 | 17 | 80 | 215 | 470 | 610 | 760 |
| Fortaleza e Natal | Praia de Iracema | 190 | 110 | 18 | 90 | 240 | 515 | 665 | 820 |
| Fortaleza e Natal | Ponta Negra | 200 | 110 | 19 | 95 | 250 | 535 | 690 | 850 |
| Fortaleza e Natal | Meireles | 220 | 110 | 22 | 105 | 280 | 590 | 755 | 930 |
| Belo Horizonte | Santa Tereza | 230 | 140 | 23 | 115 | 305 | 630 | 800 | 980 |
| Belo Horizonte | Pampulha | 240 | 140 | 25 | 120 | 320 | 655 | 830 | 1.010 |
| Belo Horizonte | Savassi | 260 | 140 | 28 | 130 | 345 | 705 | 890 | 1.080 |
| Curitiba e Porto Alegre | Largo da Ordem | 270 | 160 | 29 | 135 | 365 | 735 | 925 | 1.120 |
| Curitiba e Porto Alegre | Bom Fim | 280 | 160 | 31 | 140 | 380 | 760 | 955 | 1.150 |
| Curitiba e Porto Alegre | Batel | 300 | 160 | 34 | 155 | 410 | 815 | 1.015 | 1.220 |
| Curitiba e Porto Alegre | Moinhos de Vento | 320 | 160 | 37 | 170 | 440 | 870 | 1.085 | 1.300 |
| Rio e São Paulo | Vila Madalena | 340 | 190 | 40 | 185 | 490 | 950 | 1.180 | 1.400 |
| Rio e São Paulo | Urca | 360 | 190 | 44 | 200 | 530 | 1.020 | 1.270 | 1.500 |
| Brasília | Asa Sul | 380 | 220 | 48 | 220 | 580 | 1.130 | 1.400 | 1.650 |
| Brasília | Lago Sul | 420 | 220 | 58 | 260 | 700 | 1.370 | 1.700 | 2.000 |

### Empresas (CR$)

| Empresa | Setor | Preço | Taxa por ponto |
| --- | --- | --- | --- |
| Saci Mobilidade | Mobilidade urbana | 160.000 | 2.500 |
| Boitatá Energia | Energia | 170.000 | 2.700 |
| Uirapuru Telecom | Telecomunicações | 180.000 | 2.900 |
| Iara Saneamento | Saneamento | 190.000 | 3.100 |
| Boto Turismo | Turismo | 200.000 | 3.300 |
| Curupira Logística | Logística | 210.000 | 3.500 |

### Cartas

| Conjunto | Nome | Texto |
| --- | --- | --- |
| Oportunidade | Edital aprovado | Seu projeto cultural foi contemplado pela prefeitura. Receba CR$ 100.000. |
| Oportunidade | Safra recorde | A cooperativa em que você investiu colheu como nunca. Receba CR$ 80.000 em dividendos. |
| Oportunidade | Pastel esgotado | Sua barraca na feira vendeu tudo antes das dez da manhã. Receba CR$ 40.000. |
| Oportunidade | Aplicativo no ar | Aquela startup de amigos finalmente deu lucro. Receba CR$ 150.000. |
| Oportunidade | Cristaleira da avó | A peça empoeirada da sala era uma raridade. Receba CR$ 60.000 pelo leilão. |
| Oportunidade | Mutirão do bairro | Você reformou a praça com os vizinhos e ganhou um incentivo. Receba CR$ 50.000. |
| Oportunidade | Troco esquecido | Você achou dinheiro no bolso do casaco de inverno. Receba CR$ 20.000. |
| Oportunidade | Vaquinha da laje | Todo mundo ajuda a bater a sua laje. Receba CR$ 20.000 de cada jogador. |
| Oportunidade | Bolão da firma | Você acertou o placar da final. Receba CR$ 30.000 de cada jogador. |
| Oportunidade | Roda de samba | Vá até o Rio Vermelho curtir a noite. Se passar pelo Início, receba o salário. |
| Oportunidade | Feriadão na praia | Vá até Ponta Negra. Se passar pelo Início, receba o salário. |
| Oportunidade | Convite para a capital | Vá até o Lago Sul para uma reunião importante. |
| Oportunidade | Vento a favor | Avance direto até o Início e receba o salário. |
| Oportunidade | Visita técnica | Avance até a próxima empresa do percurso. Se estiver livre, você pode comprá-la. |
| Oportunidade | Terreno alugado | Um circo alugou seu terreno baldio por uma temporada. Receba CR$ 70.000. |
| Oportunidade | Habeas corpus | Guarde esta carta. Ela tira você da detenção uma vez e pode ser negociada. |
| Contratempo | Infiltração no teto | A chuva achou o caminho da sua sala. Pague CR$ 40.000 pelo conserto. |
| Contratempo | Obra embargada | Faltou um carimbo na licença. Pague CR$ 80.000 para regularizar. |
| Contratempo | Iluminação pública | A rua ganhou postes novos. Contribua com CR$ 30.000. |
| Contratempo | Celular no mar | A foto ficou linda, o aparelho nem tanto. Pague CR$ 35.000. |
| Contratempo | Boleto vencido | Ele estava embaixo da pilha de panfletos. Pague CR$ 50.000 com juros. |
| Contratempo | Mudança atrapalhada | O sofá não passou pela porta e foi pela janela. Pague CR$ 60.000. |
| Contratempo | Apagão no condomínio | Você bancou o gerador da festa junina. Pague CR$ 25.000. |
| Contratempo | Rodada por sua conta | Você perdeu a aposta do truco. Pague CR$ 15.000 a cada jogador. |
| Contratempo | Churrasco de última hora | Convidou todo mundo e esqueceu de cobrar. Pague CR$ 25.000 a cada jogador. |
| Contratempo | Temporal de verão | Repare seus imóveis: CR$ 25.000 por casa e CR$ 100.000 por hotel. |
| Contratempo | Vistoria da fachada | Pinte e faça o reboco: CR$ 15.000 por casa e CR$ 60.000 por hotel. |
| Contratempo | Rua interditada | Um bloco de carnaval tomou a avenida. Recue 3 casas. |
| Contratempo | Chave esquecida | Você trancou o portão com a chave dentro. Recue 2 casas. |
| Contratempo | Bagagem extraviada | Sua mala foi parar na Cidade Velha. Vá buscá-la e receba o salário ao passar pelo Início. |
| Contratempo | Contrato suspeito | A assinatura não conferiu. Vá direto para a detenção, sem receber salário. |
| Contratempo | Prima advogada | Nem tudo é azar: guarde esta carta. Ela tira você da detenção uma vez e pode ser negociada. |

<!-- tabelas:fim -->
