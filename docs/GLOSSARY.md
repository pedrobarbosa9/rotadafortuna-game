# Glossário

As palavras do jogo, como aparecem na tela, e o nome de cada uma no código. As regras completas estão em [RULEBOOK.md](RULEBOOK.md).

## Na mesa

| Palavra | O que é | No código |
| --- | --- | --- |
| Banco | Quem paga salários e recebe preços e impostos. Não quebra | `bank` |
| Carta | Oportunidade costuma ajudar, Contratempo costuma atrapalhar. São 16 de cada | `EventCard`, `DeckId` |
| Casa | **Duas coisas.** O lugar onde o peão para e a construção de um terreno. O texto da tela sempre deixa claro qual é | `BoardSpace`; `level` de 1 a 4 |
| Construção | Casa ou hotel sobre um terreno. Sobe por igual no grupo | `BUILD`, `setLevel` |
| Detenção | Onde se fica sem andar até tirar dupla, pagar fiança ou usar uma carta. Quem para nela com os dados está só visitando | `jailed`, `JAIL_DECISION` |
| Dívida | Cobrança obrigatória que o dinheiro não cobriu. A pessoa levanta fundos ou declara falência | `Debt`, `DEBT_RESOLUTION` |
| Dupla | Os dois dados iguais: joga de novo. Na terceira seguida, detenção | `extraRoll`, `doublesCount` |
| Empresa | Título sem construção. O aluguel depende dos dados e de quantas a pessoa tem | `CompanyTitle` |
| Escritura | O cartão de um título: preço, aluguéis, dono | `TitleDeed` |
| Encerrar por acordo | A mesa inteira concorda em parar, e vence o maior patrimônio | `EndProposal`, `AGREEMENT` |
| Festa | Na mesa que a liga, o que faz um título cobrar aluguel em dobro. Quem para na Praça Livre a leva para um título seu | `festival`, `START_FESTIVAL`, `PARTY_STARTED` |
| Falência | A pessoa sai, e o que ela tinha vai para o credor ou para o banco | `BANKRUPT` |
| Meta de patrimônio | Vence quem começar a própria vez com o patrimônio combinado | `goalPercent` na sala, `worthGoal` na partida, `GOAL` |
| Fiança | O preço para sair da detenção | `bail` |
| Grupo | Os terrenos de uma cor e um motivo. Completo, dobra o aluguel e permite construir | `groupId` |
| Hipoteca | O banco adianta metade do preço, e o título para de render até o resgate, 20% mais caro | `mortgaged`, `REDEEM` |
| Hotel | A construção depois da última casa. Conta como nível 5 | `level` 5 |
| Leilão | Na mesa que o liga, o título recusado vai para quem pagar mais | `auction`, `BID` |
| Lugar, assento | A posição na ordem de jogada | `order` |
| Malha Fina, Restituição | As casas de imposto e de bônus | `TAX`, `BONUS` |
| Patrimônio | Dinheiro, títulos e construções. Decide a partida com relógio | `netWorth` |
| Placa "Vende-se" | O aviso de que o dono ouve propostas por um título. Não obriga a nada | `forSale`, `SET_FOR_SALE` |
| Praça Livre | Casa de descanso. Na mesa que quiser, é de onde se leva a festa | `FREE`, `openFestival` |
| Proposta | Troca de dinheiro, títulos e cartas de saída entre duas pessoas | `Trade` |
| Salário | O que se recebe ao passar ou parar no Início | `salary` |
| Terreno | Título em que se constrói | `LandTitle` |
| Título | Terreno ou empresa: o que se compra | `Title`, `propertyId` |
| Títulos no começo | Na mesa que os liga, os títulos sorteados que cada um recebe antes do primeiro turno | `startingTitles`, `TITLES_DEALT` |
| Turno, volta | A vez de uma pessoa, com as duplas; uma volta completa no tabuleiro | `turn`, `laps` |

## Na sala

| Palavra | O que é | No código |
| --- | --- | --- |
| Anfitrião | Quem cuida das regras e do início. Durante a partida só escolhe, a mais que os outros, o ritmo dos bots e, se joga sozinho com eles, o nível | `hostId` |
| Aprender jogando | Uma partida curta contra um bot, no próprio navegador, com o próximo passo destacado | `features/lesson` |
| Bot | Jogador automático. Ocupa um lugar ou joga por quem caiu | `isBot`, `playedByBot` |
| Conjunto de regras, preset | Clássica, Rápida ou Maratona. Mudou um valor, é Personalizada | `PRESETS` |
| Lobby | A sala antes da partida | `LOBBY` |
| Plateia | Quem só assiste | `spectators` |
| Reação | Uma figura ou frase pronta | `REACTIONS` |
| Replay | A partida terminada, refeita jogada por jogada | `playReplay` |
| Seguir sem | Tirar da partida quem caiu ou parou de agir, depois do prazo | `player:remove-absent` |

## No código

| Palavra | O que é |
| --- | --- |
| Ação | O que alguém pede: `ROLL`, `BUY`. Só intenção, sem valores |
| Evento | O que aconteceu, para narrar e animar. É o histórico |
| Fase | O que a mesa espera agora. Só `settle()` a escolhe |
| Invariante | Uma verdade que nenhuma jogada pode quebrar |
| Passo | `step`: avança a cada ação de turno e impede o clique duplo. Em `GameStep`, é a ação gravada para o replay |
| Rascunho | `Draft`: a cópia em que uma ação trabalha. Recusada, é jogada fora |
| Versão | `state.version` conta gravações. `GAME_STATE_VERSION` é o formato do que se grava |
