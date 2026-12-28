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

`npm run simulate -- 150` roda partidas completas entre bots. Com 150 por linha, diferenças de até uns 8 pontos entre assentos são ruído. As tabelas abaixo são de 25/12/2026, com os bots que negociam (decisões 81 e 134), em 1.000 partidas por linha: o ruído é de uns 3 pontos.

**Os números mudaram com os bots, e não com as regras.** Os anteriores não propunham trocas que prestassem: na Rápida de quatro, 91% das partidas acabavam sem uma casa e 93% sem uma troca, e até 9% das Clássicas de seis nunca acabavam. Entre pessoas, que conversam, o de agora deve ser o retrato mais fiel.

**Clássica**, sem leilão e até restar um:

| Jogadores | Terminam | Turnos (mediana) | Vitórias por assento | Trocas | Primeira construção (turno) | Sem construção |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 99% | 151 | 50% 50% | 0,0 | 43 | 5% |
| 3 | 100% | 130 | 38% 32% 31% | 2,1 | 22 | 0% |
| 4 | 100% | 148 | 30% 26% 22% 22% | 3,0 | 23 | 0% |
| 5 | 100% | 168 | 23% 24% 18% 18% 17% | 3,6 | 26 | 0% |
| 6 | 100% | 183 | 17% 19% 18% 16% 16% 14% | 4,0 | 29 | 0% |

**A mesma mesa com leilão:**

| Jogadores | Terminam | Turnos (mediana) | Vitórias por assento | Trocas | Primeira construção (turno) | Sem construção |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 98% | 110 | 46% 54% | 0,0 | 34 | 0% |
| 3 | 100% | 128 | 37% 35% 28% | 2,3 | 22 | 0% |
| 4 | 100% | 142 | 31% 25% 23% 22% | 3,1 | 23 | 0% |
| 5 | 100% | 154 | 28% 22% 18% 18% 15% | 3,6 | 26 | 0% |
| 6 | 100% | 169 | 24% 19% 16% 16% 12% 13% | 4,1 | 27 | 0% |

- **Tudo acaba.** Uma ou duas partidas de dois em cada cem ainda empacam: entre dois, o que um ganha em uma troca o outro perde, e os bots não trocam.
- **Uma troca destrava a mesa.** Com três ou mais pessoas, o primeiro grupo sai perto do turno 22, quase sempre por uma troca, e a primeira casa logo depois.
- **Começar ajuda.** Na Clássica são até 8 pontos entre o primeiro e o último com três e quatro pessoas, e 3 com seis. Com leilão, até 11: os títulos acabam antes, e quem chega primeiro escolhe.

**Com relógio, a ordem pesa.** Mesa Clássica de seis pessoas:

| Duração | Vitórias por assento, do 1º ao 6º | Sem construção |
| --- | --- | --- |
| 20 min | 25% 23% 18% 14% 10% 10% | 73% |
| 30 min | 21% 22% 17% 14% 12% 13% | 17% |
| 60 min | 18% 19% 18% 15% 15% 14% | 0% |
| 120 min | 17% 19% 18% 16% 16% 14% | 0% |

- **A causa são os títulos livres.** Quem joga antes chega primeiro a eles. Todos têm o mesmo número de turnos, e terminar a rodada antes de encerrar não muda nada: o resultado é idêntico.
- **Partida mais longa dilui a vantagem**, porque negócios e aluguéis passam a pesar mais. Com 4 jogadores em 30 minutos é 32% 28% 22% 19%; com 3, 39% 31% 30%.
- **Não foi corrigida:** é uma mudança de valores. Dar um pouco mais de dinheiro a quem joga depois a reduz (medido em 21/12/2026: CR$ 20.000 por posição bastavam).

Limites:

- Os minutos supõem 25 segundos por turno, o ritmo entre pessoas. Em uma mesa cheia de bots um turno leva uns 8 a 10, e cabe o dobro de jogadas no mesmo tempo: `--pace 10` mede isso.
- Na simulação, um bot só joga contra cópias do equilibrado. Ela detecta desequilíbrio grosseiro; o ajuste fino depende de partidas reais.

### Os jeitos de jogar dos bots

À mesa, cada bot dá peso diferente ao dinheiro, aos títulos e às trocas (`bot/styles.ts`). Vitórias de cada jeito com os cinco na mesma mesa, trocando de assento, em 1.500 partidas por coluna. O justo é 20%, e o ruído, de uns 2 pontos:

| Jeito | Clássica, até restar um | Clássica, 30 min | Rápida, 30 min |
| --- | --- | --- | --- |
| Arrisca | 25% | 24% | 19% |
| Negocia | 21% | 20% | 19% |
| Guarda | 18% | 19% | 24% |
| Poupa | 17% | 17% | 17% |
| Equilibra | 20% | 20% | 21% |

Nenhum é o fraco da mesa, e nenhum ganha em todas: arriscar rende na partida longa, e guardar títulos, na curta, que acaba por patrimônio.

### De onde vêm os pesos dos bots

Em 27/12/2026, cada um dos 14 pesos de `bot/tuning.ts` jogou um pouco acima e um pouco abaixo, em metade das cadeiras contra o bot de então: 1.600 partidas por variação, entre Clássica e Rápida, de dois e de quatro. As três melhores repetiram a prova em 4.000 partidas inéditas, porque entre 28 tentativas alguma sempre parece ganhar por sorte.

- **Só uma se confirmou:** `hopeFree` de 0,75 para 0,55, com 53,3% das vitórias. O bot contava demais com títulos ainda livres para fechar um grupo.
- **As outras duas não passaram de 51%.** Os demais pesos já estavam perto do melhor.
- **Quatro ideias novas não ajudaram** (de 49% a 51%) e ficaram de fora: hipotecar para comprar qualquer título bom, segurar casas em vez de trocar por hotel, oferecer dois títulos ou pedir uma peça que só aproxima de um grupo, e mirar em quem lidera.
- **As outras tabelas desta página continuam valendo:** duração, trocas, construções e vitórias por assento não mudaram além do ruído.

### O que uma pessoa ouve dos bots

As tabelas acima são de bots contra bots. Aqui uma das cadeiras é de alguém que joga bem, mas nunca propõe uma troca. Medido em 26/12/2026, em 300 partidas por linha, a 12 segundos por turno. "Aceita" é quem diz sim a tudo o que não pende para o bot:

| Mesa | Bots | Partidas com alguma proposta | Propostas a quem recusa tudo (mediana) | Sem construção: recusa, aceita | Vitórias dela: recusa, aceita |
| --- | --- | --- | --- | --- | --- |
| Clássica | 1 | 89% | 7 | 8%, 0% | 47%, 18% |
| Clássica | 2 | 90% | 6 | 0%, 0% | 15%, 18% |
| Clássica | 3 | 86% | 5 | 0%, 0% | 4%, 6% |
| Rápida, 30 min | 1 | 93% | 6 | 4%, 0% | 56%, 44% |
| Rápida, 30 min | 2 | 83% | 3 | 7%, 0% | 27%, 31% |
| Rápida, 30 min | 3 | 81% | 3 | 8%, 1% | 15%, 22% |

- **Os bots procuram a pessoa**, em geral a partir do turno 30, quando os títulos já têm dono.
- **Quem não propõe perde.** Contra dois ou mais bots, eles fecham grupos entre si, e ela fica sem nenhum. O jogo avisa no fim do turno o que falta e com quem está.
- **Entre dois, aceitar tudo sai caro na Clássica.** O negócio parece bom para a pessoa e serve mais ao bot. É de propósito: ele joga para ganhar, e a tela não diz se a troca é equilibrada.

E quando é ela que propõe, ao preço da escritura, para fechar um grupo (200 partidas por mesa):

| O que ela oferece | O bot aceita |
| --- | --- |
| Só dinheiro | 4% a 10% |
| Um título que aproxima o bot de um grupo, e a diferença em dinheiro | 25% a 31% |
| Um título que fecha um grupo do bot, e a diferença em dinheiro | 46% a 81% |

Muitas vezes nem há dinheiro para a primeira: na Rápida, em 7 de cada 10. Por isso a janela de troca mostra quais títulos interessam à outra pessoa (decisão 167).

### Bots tranquilos

A mesma pessoa de antes, no nível tranquilo e no esperto, que é o padrão. "Propõe" é quem usa o atalho da tela e oferece junto um título que interessa ao bot. Vitórias dela, medidas em 27/12/2026 em 200 partidas por célula:

| Mesa | Bots | Não propõe: esperto, tranquilo | Propõe: esperto, tranquilo | O justo |
| --- | --- | --- | --- | --- |
| Clássica | 1 | 54%, 66% | 46%, 56% | 50% |
| Clássica | 3 | 5%, 22% | 12%, 38% | 25% |
| Rápida, 30 min | 1 | 53%, 82% | 47%, 73% | 50% |
| Rápida, 30 min | 3 | 19%, 19% | 19%, 24% | 25% |

- **As casas continuam.** No nível tranquilo, de 0% a 7% das partidas acabam sem construção, e a Clássica de quatro passa de 183 para 239 turnos com quem não propõe nada.
- **Onde há leilão, quem deixou passar não volta para arrematar.** Sem isso, o tranquilo comprava mais barato e ficava mais difícil que o esperto. Quem recusou por falta de dinheiro dá lances como todos.

## Regras opcionais

Onde construir, na mesa Clássica até restar um, em 500 partidas por célula. Turnos, na mediana:

| Jogadores | Clássica | Construindo também onde parar | Em qualquer terreno |
| --- | --- | --- | --- |
| 2 | 151 | 139 | 36 |
| 3 | 130 | 135 | 60 |
| 4 | 148 | 153 | 74 |
| 5 | 168 | 166 | 86 |
| 6 | 183 | 186 | 94 |

| Onde construir | Assentos com 4 | Assentos com 6 | Trocas com 4 | Primeira construção (turno) |
| --- | --- | --- | --- | --- |
| Grupo completo | 30% 26% 22% 22% | 17% 19% 18% 16% 16% 14% | 3,0 | 23 |
| Também onde parar | 28% 25% 23% 24% | 18% 21% 19% 15% 17% 10% | 2,9 | 21 |
| Qualquer terreno seu | 33% 32% 18% 18% | 24% 21% 21% 13% 10% 10% | 0,0 | 1 |

- **"Também onde parar" quase não muda a partida.** As casas soltas aparecem um pouco antes, e o grupo continua valendo a pena. É a opção para quem acha chato esperar.
- **"Qualquer terreno seu" é outro jogo.** A partida cai pela metade, ninguém precisa negociar e quem começa ganha até 14 pontos a mais que o último. A tela avisa que a sorte pesa mais. Combina com partidas curtas: na Rápida de 30 minutos, toda mesa constrói desde a primeira volta.

### Títulos no começo

Cada pessoa recebe 2 ou 3 títulos sorteados, e quem fica com os mais baratos recebe a diferença. Medido em 25/12/2026, em 1.000 partidas por célula na Rápida de 30 minutos e 500 na Clássica até restar um:

| Jogadores | Rápida: sem construção com 0, 2 e 3 títulos | Rápida: vitórias por assento com 0 | com 2 | com 3 | Clássica: turnos com 0, 2 e 3 |
| --- | --- | --- | --- | --- | --- |
| 2 | 56%, 48%, 45% | 45% 55% | 50% 50% | 49% 51% | 151, 129, 125 |
| 3 | 59%, 15%, 4% | 36% 34% 30% | 34% 34% 32% | 36% 34% 31% | 130, 110, 106 |
| 4 | 47%, 5%, 1% | 29% 23% 22% 27% | 27% 25% 24% 24% | 25% 27% 24% 24% | 148, 128, 124 |
| 5 | 44%, 3%, 1% | 27% 22% 18% 18% 16% | 24% 22% 19% 19% 16% | 21% 25% 20% 21% 14% | 168, 145, 136 |
| 6 | 34%, 2%, 0% | 26% 21% 18% 12% 11% 13% | 20% 21% 17% 16% 13% 13% | 21% 21% 16% 16% 14% 12% | 183, 161, 158 |

- **É o melhor remédio para a partida curta que acaba sem casas.** Com três ou mais pessoas e 2 títulos, sobram de 2% a 15% dessas partidas, no lugar de um terço a mais da metade. Entre dois ajuda pouco, porque os bots não trocam entre si.
- **A ordem de jogada pesa menos na Rápida.** O que favorecia quem joga antes era chegar primeiro aos títulos livres, e parte deles já tem dono.
- **Os conjuntos prontos continuam sem sorteio.** Chegar ao primeiro título é uma parte boa do jogo, e quem quer pular essa parte escolhe.

### Festa na Praça Livre

Quem para na praça leva a festa para um título seu, que cobra em dobro. Quanto ela devia durar foi medido em 27/12/2026, em 200 partidas por célula, entre bots. Cobranças em dobro por partida:

| Mesa | 2 rodadas | 3 rodadas | Até alguém a levar |
| --- | --- | --- | --- |
| Clássica, 2 jogadores | 0,4 | 0,4 | 1,5 |
| Clássica, 4 jogadores | 0,6 | 0,6 | 1,8 |
| Rápida de 30 min, 2 jogadores | 0,2 | 0,3 | 0,8 |
| Rápida de 30 min, 4 jogadores | 0,7 | 0,9 | 1,7 |

Com a festa sem prazo, comparada à mesma mesa sem festa:

| Mesa | Turnos, sem e com | Festas por partida | Aluguel a mais | Quem deu a primeira vence |
| --- | --- | --- | --- | --- |
| Clássica, 2 jogadores | 164, 153 | 3,9 | 9,8% | 46% |
| Clássica, 4 jogadores | 156, 151 | 4,1 | 5,6% | 30% |
| Rápida de 30 min, 2 jogadores | 102, 98 | 2,7 | 7,9% | 51% |
| Rápida de 30 min, 4 jogadores | 143, 141 | 4,0 | 5,2% | 36% |

- **Com prazo, a festa quase nunca rendia.** Com cinco rodadas ainda eram de 0,4 a 1,1 cobranças por partida. Sem prazo, ela também é mais simples de explicar.
- **Ela não decide a partida.** A duração quase não muda. Quem dá a primeira vence entre 46% e 51% das partidas de dois, e de 30% a 36% das de quatro. Parte disso é de quem já tinha mais títulos quando parou ali.

## Meta de patrimônio

Medida em 25/12/2026, em 500 partidas por célula: a mediana de turnos e, entre parênteses, quanto isso dá a 25 segundos por turno.

| Mesa | Meta | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- |
| Clássica | 150% | 66 (28 min) | 74 (31 min) | 72 (30 min) | 77 (32 min) | 79 (33 min) |
| Clássica | 200% | 122 (51 min) | 96 (40 min) | 98 (41 min) | 98 (41 min) | 101 (42 min) |
| Clássica | 300% | 151 (63 min) | 127 (53 min) | 133 (55 min) | 132 (55 min) | 133 (55 min) |
| Rápida, sem relógio | 150% | 18 (8 min) | 29 (12 min) | 45 (19 min) | 61 (25 min) | 72 (30 min) |
| Rápida, sem relógio | 200% | 25 (10 min) | 47 (20 min) | 73 (30 min) | 99 (41 min) | 105 (44 min) |
| Rápida, sem relógio | 300% | 46 (19 min) | 96 (40 min) | 127 (53 min) | 143 (60 min) | 143 (60 min) |
| Maratona, sem relógio | 150% | 72 (30 min) | 68 (28 min) | 68 (28 min) | 71 (30 min) | 74 (31 min) |
| Maratona, sem relógio | 200% | 119 (50 min) | 89 (37 min) | 89 (37 min) | 93 (39 min) | 96 (40 min) |
| Maratona, sem relógio | 300% | 130 (54 min) | 116 (48 min) | 123 (51 min) | 126 (52 min) | 127 (53 min) |

- **Toda partida termina**, em qualquer mesa e com qualquer meta.
- **Quase ninguém quebra** com 150%: a corrida acaba antes das falências. Com 300%, são perto de duas por partida na Clássica.
- **As porcentagens** saíram de uma primeira medida com 150%, 200%, 250%, 300% e 400%. A de 250% ficava perto demais das vizinhas, e a de 400% demorava demais.
- **Em porcentagem, e não em dinheiro**, a meta acompanha o dinheiro inicial. CR$ 3.000.000 fixos seriam o dobro do que se tem no começo da Clássica, e só um quinto a mais em uma mesa que comece com CR$ 2.500.000.

## Presets

A Clássica está na primeira tabela. Os outros, em 1.000 partidas por linha, com a duração que cada um sugere.

**Rápida**, com leilão e 30 minutos, a 25 segundos por turno:

| Jogadores | Vitórias por assento | Trocas | Sem construção | Falências | Títulos livres no fim |
| --- | --- | --- | --- | --- | --- |
| 2 | 45% 55% | 0,0 | 56% | 0,2 | 3,7 |
| 3 | 36% 34% 30% | 0,6 | 59% | 0,1 | 3,3 |
| 4 | 29% 23% 22% 27% | 1,0 | 47% | 0,1 | 3,4 |
| 5 | 27% 22% 18% 18% 16% | 1,2 | 44% | 0,1 | 3,3 |
| 6 | 26% 21% 18% 12% 11% 13% | 1,3 | 34% | 0,1 | 3,4 |

A mesma mesa a 10 segundos por turno, como contra bots (500 partidas por linha):

| Jogadores | Vitórias por assento | Trocas | Sem construção | Falências | Títulos livres no fim |
| --- | --- | --- | --- | --- | --- |
| 2 | 45% 55% | 0,0 | 2% | 0,9 | 2,5 |
| 3 | 37% 33% 30% | 2,0 | 0% | 1,7 | 1,4 |
| 4 | 30% 27% 20% 23% | 2,9 | 0% | 2,2 | 0,7 |
| 5 | 25% 22% 20% 16% 16% | 3,3 | 0% | 2,7 | 0,6 |
| 6 | 27% 22% 16% 12% 12% 9% | 3,6 | 0% | 3,3 | 0,6 |

- **Entre pessoas, 72 turnos são poucos** para juntar um grupo com CR$ 1.000.000: de um terço a pouco mais da metade das partidas se decide por títulos e dinheiro, sem uma casa. Nenhum valor foi mudado por isso: é o preço de acabar em meia hora. Quem quer casas nela tem duas opções: títulos no começo, que resolvem quase sempre, ou "Também onde parar", que deixa uma em cada dez sem construção.
- **Contra bots, quase toda partida tem construções e falências.**

**Maratona**, com 2 horas:

| Jogadores | Vitórias por assento | Trocas | Sem construção | Falências | Títulos livres no fim |
| --- | --- | --- | --- | --- | --- |
| 2 | 52% 48% | 0,0 | 7% | 0,9 | 7,7 |
| 3 | 38% 31% 31% | 2,2 | 0% | 2,0 | 8,6 |
| 4 | 26% 29% 22% 24% | 3,1 | 0% | 3,0 | 6,6 |
| 5 | 24% 21% 19% 17% 19% | 3,9 | 0% | 4,0 | 5,0 |
| 6 | 18% 19% 16% 17% 15% 14% | 4,3 | 0% | 4,9 | 3,7 |

Sem relógio ela também acaba: 99% das vezes com dois e sempre daí para cima, com a mediana entre 116 e 188 turnos. Antes, com bots que não trocavam, a de seis acabava em 45% das vezes, e uma primeira versão com CR$ 2.500.000 e salário de CR$ 150.000, em 29%. Foi por isso que ela ficou com menos dinheiro. O motivo continua valendo para uma mesa em que ninguém queira negociar: dinheiro demais compra um título de cada cor para cada um, e aí ninguém completa grupo nem quebra. A duração de 2 horas é a garantia.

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

A mesma mesa Clássica de quatro pessoas, sem relógio, com uma carta a menos no baralho por vez. São 300 partidas por linha, de 25/12/2026.

**Nenhuma carta decide a partida.** Sem uma delas a mediana fica entre 142 e 156 turnos, contra 148 com todas, e a vitória de cada assento muda no máximo 5 pontos: diferenças que cabem no ruído de uma amostra deste tamanho. Nem as que se destacariam pelo valor (Aplicativo no ar, CR$ 150.000) ou pelo efeito (Contrato suspeito, Temporal de verão) aparecem. Nenhuma foi mudada.

O que esta conta não vê: a graça de uma carta, e o efeito dela em uma partida específica. Ela só diz que o baralho não tem uma peça desequilibrada.

<details>
<summary>As 32 cartas</summary>

| Sem a carta | Turnos (mediana) | Terminam | Vitórias por assento |
| --- | --- | --- | --- |
| *nenhuma (referência)* | 148 | 100% | 28% 26% 23% 23% |
| Edital aprovado | 142 | 100% | 26% 28% 24% 22% |
| Safra recorde | 148 | 100% | 28% 25% 25% 22% |
| Pastel esgotado | 145 | 100% | 29% 27% 24% 21% |
| Aplicativo no ar | 148 | 100% | 30% 24% 23% 23% |
| Cristaleira da avó | 151 | 100% | 30% 26% 24% 19% |
| Mutirão do bairro | 147 | 100% | 30% 23% 28% 19% |
| Troco esquecido | 147 | 100% | 29% 26% 25% 20% |
| Vaquinha da laje | 145 | 100% | 29% 24% 25% 22% |
| Bolão da firma | 149 | 100% | 31% 27% 20% 22% |
| Roda de samba | 156 | 100% | 29% 26% 25% 20% |
| Feriadão na praia | 149 | 100% | 28% 25% 23% 25% |
| Convite para a capital | 150 | 100% | 29% 23% 26% 22% |
| Vento a favor | 149 | 100% | 29% 25% 24% 23% |
| Visita técnica | 149 | 100% | 29% 26% 22% 24% |
| Terreno alugado | 153 | 100% | 30% 27% 22% 21% |
| Habeas corpus | 149 | 100% | 29% 25% 25% 21% |
| Infiltração no teto | 148 | 100% | 27% 24% 24% 25% |
| Obra embargada | 148 | 100% | 26% 25% 25% 24% |
| Iluminação pública | 146 | 100% | 25% 27% 23% 25% |
| Celular no mar | 149 | 100% | 26% 27% 22% 25% |
| Boleto vencido | 150 | 100% | 27% 26% 23% 24% |
| Mudança atrapalhada | 148 | 100% | 26% 28% 22% 24% |
| Apagão no condomínio | 149 | 100% | 27% 24% 24% 25% |
| Rodada por sua conta | 148 | 100% | 26% 28% 22% 24% |
| Churrasco de última hora | 149 | 100% | 26% 28% 23% 23% |
| Temporal de verão | 148 | 100% | 28% 28% 22% 22% |
| Vistoria da fachada | 148 | 100% | 27% 29% 25% 19% |
| Rua interditada | 152 | 100% | 30% 24% 22% 23% |
| Chave esquecida | 150 | 100% | 31% 22% 21% 26% |
| Bagagem extraviada | 148 | 100% | 27% 26% 22% 25% |
| Contrato suspeito | 146 | 100% | 27% 25% 25% 23% |
| Prima advogada | 146 | 100% | 29% 26% 21% 24% |

</details>

`npm run simulate -- 300 --preset classica --players 4 --without all` refaz a tabela.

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
| Títulos no começo | 0 | 0 | 0 | 0, 2, 3 |
| Festa na Praça Livre | não | não | não | sim ou não |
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
