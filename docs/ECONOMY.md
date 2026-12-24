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

**Com relógio, a ordem pesa.** Seis jogadores, modo tradicional:

| Duração | Vitórias por assento, do 1º ao 6º | Títulos no fim, do 1º ao 6º |
| --- | --- | --- |
| 20 min | 25% 21% 18% 13% 12% 11% | 4,1 a 3,1 |
| 30 min | 23% 20% 18% 15% 13% 12% | 4,7 a 3,6 |
| 60 min | 22% 19% 18% 15% 15% 12% | 5,2 a 4,0 |
| 120 min | 18% 19% 17% 16% 17% 15% | 5,0 a 4,0 |

- **A causa são os títulos livres.** Quem joga antes chega primeiro a eles. Todos têm o mesmo número de turnos, e terminar a rodada antes de encerrar não muda nada: o resultado é idêntico.
- **Partida mais longa dilui a vantagem**, porque negócios e aluguéis passam a pesar mais. Sem relógio ela quase some.
- Com 4 jogadores em 30 minutos é 31% 27% 24% 18%; com 3, 39% 33% 28%. O modo com leilão não muda o quadro.
- **Não foi corrigida:** é uma mudança de valores. Na simulação, começar com CR$ 20.000 a mais por posição (o 6º com CR$ 1.600.000) leva os seis a 18% 17% 18% 15% 17% 15% em 30 minutos.

**Leilão.** Com bots que recusam metade das compras, uma partida de 60 minutos tem uns 15 leilões, com 20 lances na mediana e 42 no máximo. Eles disputam até o preço de tabela, então isto mede a duração, e não quanto as pessoas pagariam.

Limites:

- As partidas que não terminam em 3.000 turnos são impasses em que ninguém completa grupos: os bots negociam mal. Pessoas tendem a destravar isso conversando, e a opção com tempo existe para quem quer garantia de fim.
- Os bots são razoáveis, não bons. A simulação detecta desequilíbrio grosseiro; o ajuste fino depende de partidas reais.

## Partidas de verdade

`npm run db:stats` resume as partidas terminadas que estão no banco: tempo jogado, turnos, primeiro grupo completo, negócios, falências e vitórias por ordem de jogada. Compare com as tabelas acima antes de mudar um valor.

- As partidas somem do banco com a limpeza, então anote o resultado de vez em quando.
- Pausas de mais de 3 minutos entre duas jogadas contam como 3.
- Com menos de umas 30 partidas do mesmo tipo, as vitórias por assento não dizem nada.

## Como mexer nos valores

1. Altere os dados.
2. Rode `npm test`: os testes de dados verificam a curva, os inteiros e se o texto de cada carta bate com o efeito.
3. Rode `npm run simulate -- 150` e compare com a tabela acima.
4. Rode `npm run docs:economy` para atualizar as tabelas abaixo.

## Tabelas

<!-- tabelas:inicio (geradas por npm run docs:economy) -->

### Parâmetros gerais (CR$)

| Parâmetro | Valor |
| --- | --- |
| Dinheiro inicial | 1.500.000 |
| Reserva total do banco | 40.000.000 |
| Salário no Início | 100.000 |
| Fiança | 50.000 |
| Malha Fina (imposto) | 120.000 |
| Restituição (bônus) | 80.000 |
| Hipoteca | 50% do preço |
| Juros do resgate | 20% da hipoteca |
| Taxa de cartório na negociação de hipotecados | 10% da hipoteca |
| Venda de construções | 50% do custo |
| Aluguel básico com grupo completo | × 2 |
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
| Oportunidade | Edital aprovado | Seu projeto cultural foi contemplado pela prefeitura. Receba CR$ 100.000. |
| Oportunidade | Safra recorde | A cooperativa em que você investiu colheu como nunca. Receba CR$ 80.000 em dividendos. |
| Oportunidade | Pastel esgotado | Sua barraca na feira vendeu tudo antes das dez da manhã. Receba CR$ 40.000. |
| Oportunidade | Aplicativo no ar | Aquela startup de amigos finalmente deu lucro. Receba CR$ 150.000. |
| Oportunidade | Cristaleira da avó | A peça empoeirada da sala era uma raridade. Receba CR$ 60.000 pelo leilão. |
| Oportunidade | Mutirão do bairro | Você reformou a praça com os vizinhos e ganhou um incentivo. Receba CR$ 50.000. |
| Oportunidade | Troco esquecido | Você achou dinheiro no bolso do casaco de inverno. Receba CR$ 20.000. |
| Oportunidade | Vaquinha da laje | Todo mundo ajuda a bater a sua laje. Receba CR$ 20.000 de cada jogador. |
| Oportunidade | Bolão da firma | Você acertou o placar da final. Receba CR$ 30.000 de cada jogador. |
| Oportunidade | Roda de samba | Vá até o Rio Vermelho curtir a noite. Se passar pelo Início, receba o salário. |
| Oportunidade | Feriadão na praia | Vá até Ponta Negra. Se passar pelo Início, receba o salário. |
| Oportunidade | Convite para a capital | Vá até o Lago Sul para uma reunião importante. |
| Oportunidade | Vento a favor | Avance direto até o Início e receba o salário. |
| Oportunidade | Visita técnica | Avance até a próxima empresa do percurso. Se estiver livre, você pode comprá-la. |
| Oportunidade | Terreno alugado | Um circo alugou seu terreno baldio por uma temporada. Receba CR$ 70.000. |
| Oportunidade | Habeas corpus | Guarde esta carta. Ela tira você da detenção uma vez e pode ser negociada. |
| Contratempo | Infiltração no teto | A chuva achou o caminho da sua sala. Pague CR$ 40.000 pelo conserto. |
| Contratempo | Obra embargada | Faltou um carimbo na licença. Pague CR$ 80.000 para regularizar. |
| Contratempo | Iluminação pública | A rua ganhou postes novos. Contribua com CR$ 30.000. |
| Contratempo | Celular no mar | A foto ficou linda, o aparelho nem tanto. Pague CR$ 35.000. |
| Contratempo | Boleto vencido | Ele estava embaixo da pilha de panfletos. Pague CR$ 50.000 com juros. |
| Contratempo | Mudança atrapalhada | O sofá não passou pela porta e foi pela janela. Pague CR$ 60.000. |
| Contratempo | Apagão no condomínio | Você bancou o gerador da festa junina. Pague CR$ 25.000. |
| Contratempo | Rodada por sua conta | Você perdeu a aposta do truco. Pague CR$ 15.000 a cada jogador. |
| Contratempo | Churrasco de última hora | Convidou todo mundo e esqueceu de cobrar. Pague CR$ 25.000 a cada jogador. |
| Contratempo | Temporal de verão | Repare seus imóveis: CR$ 25.000 por casa e CR$ 100.000 por hotel. |
| Contratempo | Vistoria da fachada | Pinte e faça o reboco: CR$ 15.000 por casa e CR$ 60.000 por hotel. |
| Contratempo | Rua interditada | Um bloco de carnaval tomou a avenida. Recue 3 casas. |
| Contratempo | Chave esquecida | Você trancou o portão com a chave dentro. Recue 2 casas. |
| Contratempo | Bagagem extraviada | Sua mala foi parar na Cidade Velha. Vá buscá-la e receba o salário ao passar pelo Início. |
| Contratempo | Contrato suspeito | A assinatura não conferiu. Vá direto para a detenção, sem receber salário. |
| Contratempo | Prima advogada | Nem tudo é azar: guarde esta carta. Ela tira você da detenção uma vez e pode ser negociada. |

<!-- tabelas:fim -->
