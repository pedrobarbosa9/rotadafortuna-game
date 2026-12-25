# Auditoria de dezembro de 2026

Objetivo: deixar o jogo confiável para testes com pessoas reais. Nenhuma funcionalidade nova. Cada defeito abaixo foi reproduzido antes de ser corrigido, salvo onde está dito o contrário, e virou teste permanente.

## Defeitos corrigidos

### Dinheiro e partida

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 1 | Um lance de leilão reenviado após uma queda valia no leilão seguinte | Pessoa comprava outro imóvel sem querer | `attack` |
| 2 | Se o banco gravasse uma jogada e a confirmação se perdesse, a memória ficava para trás | Toda jogada seguinte era recusada até reiniciar o servidor | `recovery` |
| 3 | Falha ao gravar o fim do prazo de um leilão | Partida congelada para sempre | `recovery` |
| 4 | Falha ao gravar entrada, peça ou regras | O servidor mostrava algo que não existia no banco | `recovery` |
| 5 | Exclusão de uma sala caía na transação de outra e era desfeita junto | Sala apagada reaparecia | `database` |

### Conexão e salas

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 6 | Redes que bloqueiam WebSocket não conectavam nunca | Jogo inacessível nelas | `network` |
| 7 | Quem retomava podia receber um retrato da sala mais velho que o último aviso | Tela mostrava presença errada | `races` |
| 8 | Conexão que caía enquanto a entrada era gravada (só com banco lento) | Participante "conectado" que ninguém conseguia remover | `races` |
| 9 | Última pessoa saindo no instante em que outra entrava (só com banco lento) | Duas cópias da mesma sala | `races` |
| 10 | Falha ao gravar o relógio impedia a volta à partida | Pessoa presa do lado de fora | `recovery` |
| 11 | Tentar entrar em uma sala cheia soltava o lugar na sala atual | Perda do lugar | `races` |

### Segurança

| # | Defeito | Situação |
| --- | --- | --- |
| 12 | Falha alta no pacote `effect` (CVE-2026-121707) | Corrigida. Detalhes em [DECISIONS.md](DECISIONS.md#vulnerabilidades-de-dependências) |
| 13 | Mensagens sem pedido de confirmação escapavam do limite de frequência | Corrigido (`attack`) |
| 14 | Não dava para restringir o endereço em que o servidor escuta | Nova variável `HOST`, necessária atrás de um proxy |

Nenhum dos ataques tentados mudou saldo, dados, preço, dono, vez ou sala: resultado adulterado, ação em nome de outro, ação fora da vez ou da fase, partida de outra sala, eventos que só o servidor envia, nomes internos do JavaScript no lugar de identificadores.

### Interface

| # | Defeito | Teste |
| --- | --- | --- |
| 15 | Avisos de erro ficavam escondidos atrás da janela aberta | `feedback` |
| 16 | Com a sessão aberta em outro lugar, a janela antiga continuava por cima do aviso | `feedback` |
| 17 | "Contrapropor" recusava a proposta na hora; desistir a perdia | `feedback` |
| 18 | A ciência de hipoteca continuava marcada depois de mudar o que se recebe | `feedback` |
| 19 | Quem lia a carta de outra pessoa via o leilão até 6 segundos atrasado, de um total de 20 | `feedback` |
| 20 | Convite copiado em `localhost` não abria em outro aparelho, sem avisar | `feedback` |
| 21 | No celular, a decisão da vez podia ficar fora da parte visível | `feedback` |
| 22 | Nada indicava que o servidor estava demorando | `feedback` |
| 23 | Com a tela de vitória aberta, o teclado ainda alcançava o tabuleiro atrás | Verificado pela varredura de `layout` |
| 24 | Textos: sala encerrada dizia "já começou"; fiança sem saldo não explicava a dívida; "1 turnos" | Sem teste próprio |

## Regras

Um juiz independente (`packages/game-engine/test/referee.ts`) relê os eventos de 360 partidas e refaz cada cobrança, movimento, posse e troca de turno a partir do texto do RULEBOOK, sem usar o código das regras. Não houve divergência. Para provar que ele enxerga erros, o mecanismo foi quebrado de 12 formas, e ele acusou as 12.

A única contradição estava no texto: o livro dizia que o turno "acaba" na terceira falha da detenção, mas o jogador ainda administra seus bens. O texto foi corrigido.

## O que permanece

- **Nunca testado:** um iPhone de verdade, jogo pela internet, PostgreSQL. Depois desta auditoria, o Android foi conferido em um Galaxy A55 e o motor do Safari, no computador (veja [TEST_PLAN.md](TEST_PLAN.md)).
- **Conluio:** um devedor pode vender barato a alguém antes de falir, e quem abandona com dívida entrega tudo ao credor. É o que o livro permite; mudar é decisão de regra.
- **Partidas longas:** nas simulações, de 3% a 10% das partidas com 5 ou 6 bots não terminam em 3.000 turnos. O modo com tempo resolve.
- **Vantagem de quem começa, no modo com tempo:** medida e explicada em [ECONOMY.md](ECONOMY.md#equilíbrio-medido). Corrigir é decisão sobre valores.
- **Publicação:** pendências em [DEPLOYMENT.md](DEPLOYMENT.md).

## Resultado dos testes em 19/12/2026

| Verificação | Resultado |
| --- | --- |
| `npm run check` (tipos, lint, testes e build) | Sem erros, 246 testes |
| `npm run test:e2e` | 35 de 35 |
| `npm run test:e2e:partida` | Vitória em 422 turnos e 2.118 eventos, com 12 páginas atualizadas, 12 navegadores reabertos, 11 reinícios do servidor e 35 conferências sem divergência |
| `npm audit` e `npm audit --omit=dev` | 0 vulnerabilidades |

Navegadores: Chromium do Playwright em todos os testes; Chrome 159, Edge 159 e Firefox 162 instalados, juntos em uma mesa.

# Revisão de 20/12/2026: operação, iPhone e acessibilidade

Regras, valores e o visual aprovado não mudaram. O `GameState` ganhou só o número do formato (`schemaVersion`). Os defeitos abaixo foram reproduzidos antes da correção, menos o 31 e o 33, encontrados lendo o código.

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 25 | Ao desligar, o servidor descartava as últimas respostas | A jogada valia, mas a pessoa via erro e reenviava | `operation` |
| 26 | A verificação de saúde respondia "tudo certo" com o banco travado. Um `SELECT 1` puro também: ele nem abre o arquivo | Queda sem alerta | `operation` |
| 27 | No motor do Safari, o botão do lance ficava atrás do teclado | Lance impossível no iPhone | `iphone` |
| 28 | Campos do leilão com 14 px | O Safari ampliaria a página ao focar | `iphone` |
| 29 | Fechar uma janela cujo botão de origem sumiu perdia o foco | Quem usa teclado recomeçava do topo da página | `accessibility` |
| 30 | Botões desabilitados com contraste de até 2,1 | Texto ilegível, inclusive as regras que o convidado lê no lobby | `accessibility` |
| 31 | Com uma janela aberta, o leitor de tela não ouvia nada da mesa, e a carta nunca era falada na hora | Vez e carta perdidas | `accessibility` |
| 32 | Quem atualizava a página perto do fim via menos itens em "O que marcou a partida" | Duas pessoas na mesma mesa com vitórias diferentes na tela | `highlights`, `endgame` |
| 33 | A partida gravada era lida sem conferência | Um campo a menos, ou um servidor mais antigo que o banco, quebraria a partida no meio de uma jogada | `legacy` |
| 34 | O Samsung Internet trocava a cor dos bairros no modo escuro | Amarelo virava marrom | Medido no aparelho |

Conferido também no Galaxy A55 físico, com Chrome e toques reais: lance com o teclado do sistema aberto, aviso por cima de uma janela aberta e mesa deitada em tela cheia, que agora se afasta 32 px do recorte da câmera.

Um iPhone **não** foi usado em nenhum momento.

| Verificação em 20/12/2026 | Resultado |
| --- | --- |
| `npm run check` | Sem erros, 355 testes |
| `npm run test:e2e` | 82 de 82: 69 em Chromium, um deles com Chrome, Edge e Firefox na mesma mesa, e 13 em WebKit |
| Prova dos testes novos | Com as correções do teclado e do tamanho do campo desligadas, 4 dos 5 testes de iPhone envolvidos falham. Com o texto secundário clareado de propósito, o verificador acusa. Com os destaques escolhidos na tela, como antes, o negócio do início some da lista de quem recarregou |
| `npm run test:e2e:partida` | Não repetido nesta revisão |

## Depois de uma análise externa, no mesmo dia

Regras e valores não mudaram. Na escritura de um terreno com construções, "Hipotecar" e "Vender tudo do grupo" trocaram de lugar. Os quatro defeitos foram reproduzidos antes da correção.

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 35 | Com o mouse, depois de "Construir", o botão debaixo do cursor virava "Vender tudo do grupo" ou "Vender hotel", sem confirmação. Com o dedo, a venda também surgia ali, mas pedia confirmação | Um clique a mais vendia o grupo inteiro pela metade | `economy` |
| 36 | Apelidos invisíveis, só de pontuação ou com acentos empilhados eram aceitos, e letras de largura especial escapavam do filtro | Ninguém sabia quem era na mesa, ou o texto invadia a linha de cima | `nicknames` |
| 37 | Um erro ao desenhar a tela apagava a página inteira, sem explicação nem registro | A pessoa achava que o jogo tinha caído, e ninguém ficava sabendo | `feedback`, `operation` |
| 38 | O banco ia várias vezes ao disco a cada jogada | Metade da capacidade. Com 150 mesas agindo sem parar, resposta mediana de 781 ms; agora, 343 ms | `database` |

| Verificação | Resultado |
| --- | --- |
| `npm run check` | Sem erros, 400 testes |
| `npm run test:e2e` | 90 de 90 |
| `npm run test:e2e:partida` | Feita **antes** destas quatro correções: vitória em 572 turnos e 2.995 eventos, com 16 páginas atualizadas, 16 navegadores reabertos, 15 reinícios do servidor e 47 conferências sem divergência |
| Banco gravado pela versão anterior | Aberto pela nova, com o programa morto à força duas vezes. Auditoria contábil sem divergência |

# Revisão de 21/12/2026: pendências fechadas

Aqui houve mudança de regras, pedida e registrada no [RULEBOOK](RULEBOOK.md): prazo por decisão no modo com tempo, seguir sem quem está parado, leilão que não espera quem não tem saldo e fica mais rápido depois de dez lances, e anfitrião que tira alguém do lobby. Preços, aluguéis e valores das cartas não mudaram.

## O que faltava

| # | Defeito ou lacuna | Consequência | Teste |
| --- | --- | --- | --- |
| 39 | Lobby em que nada começou ficava 30 dias no banco | Apelidos guardados sem motivo, e códigos ocupados | `rooms` |
| 40 | Apelidos com letras de outro alfabeto passavam por outros na mesma sala | Alguém podia propor negócios fingindo ser outra pessoa | `nicknames` |
| 41 | Erros em cliques e promessas não eram avisados ao servidor | Um botão que não faz nada, e ninguém ficava sabendo | `feedback` |
| 42 | O texto de um erro podia levar o código da sala ao log | O código é o convite | `operation`, `feedback` |
| 43 | Ao desbloquear o celular, a mesa ficava parada até a próxima jogada. Com a conexão morta, até 20 segundos | A pessoa olhava uma situação vencida | `network` |
| 44 | Um defeito que derrubasse o servidor saía em texto puro, sem passar pelo apagador de tokens | Log ilegível para quem lê JSON, e risco de vazar um segredo | `operation` |
| 45 | Nada impedia escrita no banco fora de transação, só o costume | Uma sala podia desfazer a gravação de outra (defeito 5) | `lint` |
| 46 | `geometry.ts` e `board.css` podiam se separar sem aviso | Peões flutuando fora das casas | `geometry` |
| 47 | No percurso do celular, o título hipotecado só mostrava o dono pela cor | Quem não distingue as cores não sabia de quem era | `rules` |
| 48 | O painel mais alto que o celular deitado saía pelo topo da tela | O título "Você deve" cortado | Conferido por captura |
| 49 | Quem está na frente podia segurar a vez até o tempo da partida acabar | Vitória por demora | `timeout`, `game`, `rules` |
| 50 | Com "reduzir movimento" ligado no aparelho, "Confirmar?" aparecia por cima do texto antigo do botão por uns 50 ms | Um borrão rápido ao vender ou hipotecar. O segundo toque funcionava | `interface` |

## O que já estava certo

- Apelidos com controles de direção do texto (U+202E, U+2066 a U+2069 e os demais) já eram recusados. Agora há teste para mais deles.
- `.env` do túnel com `HOST=127.0.0.1` e `TRUST_PROXY=true`, e leitura do último item de `X-Forwarded-For`.
- `GAME_STATE_VERSION` é a constante e `schemaVersion` é o campo gravado. São o mesmo número, e o esquema recusa qualquer outro.
- No tabuleiro, o dono sempre teve o desenho do peão além da cor.
- A carta "Visita técnica" não precisa falar em salário: neste tabuleiro ela nunca passa pelo Início. Uma análise anterior dizia o contrário.

## O juiz de regras

`referee.ts` já cobria o modo com leilão, mas não conferia **por que** um leilão acabava, e nunca tinha visto uma partida com relógio: o parâmetro existia e nenhum teste o usava. Agora cobre os dois. Das situações raras, a falência fora da vez aparecia 8 vezes em 376 partidas sorteadas, e grupo com hotel vendido sem casas no banco e fim do tempo com dívida, nenhuma. Foram montadas à mão. Não houve divergência entre o código e o livro.

## O que a partida completa mostrou

A primeira partida completa depois da confirmação em dois toques passou, mas o resumo dela trazia 4.769 cliques em "levantar dinheiro" para seis dívidas. Nas anteriores eram dezenas. Uma dívida tinha ficado cinco minutos parada.

A causa era o defeito 50: o robô lia a tela no meio da sobreposição, não reconhecia "Confirmar?" e clicava no botão vizinho, o que desarmava o primeiro. Uma pessoa insiste no mesmo botão, e aí funciona. O defeito foi corrigido no CSS, e não no robô. E o teste, que esperaria para sempre, agora falha se a mesa passar 30 segundos sem uma jogada.

## Provas de que os testes enxergam

| O que foi estragado de propósito | Resultado |
| --- | --- |
| Restaurar só copiando por cima do banco, com o `-wal` antigo ao lado | O jogo sobe com as jogadas do WAL antigo, e o teste acusa |
| Página sem os avisos de volta ao primeiro plano | Os quatro testes falham; o da internet que volta, em 5 de 5 vezes |
| `gap` do tabuleiro mudado só no CSS | O teste de medidas acusa |
| Escrita avulsa e lista de um item em transação | O lint recusa |
| Transição de 1 ms de volta no movimento reduzido | O teste de `interface` falha, e o robô gasta de 3 a 37 cliques onde bastam 2 |

## Resultado dos testes em 21/12/2026

| Verificação | Resultado |
| --- | --- |
| `npm run check`, em uma pasta limpa depois de `npm ci` | Sem erros, 481 testes |
| `npm run test:e2e` | 105 de 105: 92 em Chromium e 13 em WebKit |
| `npm run test:e2e:partida`, depois de todas as correções | Vitória em 241 turnos e 1.476 eventos, com 7 páginas atualizadas, 7 navegadores reabertos, 6 reinícios do servidor e 20 conferências sem divergência. 15 dívidas, com 33 vendas e hipotecas em 33 confirmações |
| `npm audit` e `npm audit --omit=dev` | 0 vulnerabilidades |
| Partidas já gravadas no banco | Abrem na versão nova. Auditoria contábil sem divergência |

Não testado: túnel real da Cloudflare, aparelho Android físico com estas mudanças, workflow rodando no GitHub e tarefa registrada no Agendador do Windows.

# Revisão de 23/12/2026: depois de uma análise da arquitetura

A análise foi escrita a partir da documentação, sem olhar o código. Cada ponto foi conferido nele. Três eram defeitos, reproduzidos antes de corrigir. Nenhuma regra, valor ou tela mudou.

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 51 | O prazo da decisão entrou no formato gravado sem `GAME_STATE_VERSION` subir | Quem voltasse ao servidor anterior e depois avançasse podia encontrar partidas com tempo que não abriam mais: 13 de 200 | `legacy` |
| 52 | O tempo em que o computador do servidor dormia contava para os prazos | A partida com tempo acabava sozinha ao acordar, com um vencedor declarado | `sleep` |
| 53 | O `daily-backup.ps1` só apagava a cópia depois de completar 7 dias, e a próxima limpeza era no dia seguinte | Um apelido podia ficar quase 31 dias guardado, e a página promete 30 | `dailyBackup` |

O que a análise pedia e já existia: gravação condicionada à versão anterior, tela que ignora estado antigo, comando repetido que vale uma vez só, releitura do banco depois de uma gravação incerta e tarefa que não roda em sala descartada.

O que ficou como está, por decisão: várias instâncias, métricas de latência, código da sala no log do servidor (mudou na última revisão) e uma nova tentativa a cada 1,5 segundo quando o banco falha no fim de um prazo.

## Provas

| Verificação | Resultado |
| --- | --- |
| Servidor congelado de verdade por 15 a 45 segundos, com o prazo da partida, da decisão ou do leilão vencendo nesse meio | Nas 6 situações, tudo seguiu com o tempo que restava |
| 600 partidas começadas na versão publicada, jogadas na anterior a ela e abertas nesta | Todas abrem. As com tempo vão até o fim |
| As versões `eec7368` e `751f856` diante de uma partida gravada nesta | Recusam, sem alterar nada |
| Páginas abertas na versão anterior com o servidor trocado no meio da partida, e o contrário | A partida segue e os saldos conferem. Feito antes destas correções |
| Cada proteção retirada de propósito | Os testes acusam as quatro |
| Tipos, lint, `npm test` e build, em uma cópia | Sem erros, 496 testes |
| `npm run test:e2e`, em uma cópia | 105 de 105: 92 em Chromium e 13 em WebKit |
| `npm run test:e2e:partida` | Vitória em 246 turnos e 1.447 eventos, com 7 páginas atualizadas, 7 navegadores reabertos, 6 reinícios do servidor e 20 conferências sem divergência |

Não testado: o computador suspenso pelo próprio Windows (o que foi congelado foi o processo) e a tarefa registrada no Agendador.

# Segunda análise de 23/12/2026: regras do modo com tempo e dados apagados

Outra análise feita só pela documentação. Cada ponto foi conferido no código, e os que pareciam reais foram reproduzidos em uma cópia antes de corrigir. Os dois primeiros mudam regras do modo com tempo: as dívidas são quitadas no fim, e só a primeira decisão do turno tem 90 segundos. As outras usam o que sobrou, com pelo menos 30, e depois de um leilão são sempre 30, mesmo que antes sobrasse mais.

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 54 | No fim do tempo, a dívida em aberto era paga só com o dinheiro em caixa | Compensava dever e esperar o relógio. Quem trocasse o caixa por um título antes não pagava nada | `endgame`, `refereeTimers` |
| 55 | Cada decisão do turno tinha 90 segundos próprios | Quem lidera podia segurar a vez por 4 minutos e meio em um turno comum, e por mais de 10 com duas duplas | `timeout` |
| 56 | Apagar uma sala só marcava o espaço como livre no arquivo do banco | Os apelidos continuavam legíveis no banco e nas cópias, e a página promete que somem em 30 dias | `database` |

O que não se confirmou:

- **Uma pessoa só queimar o relógio no leilão.** Ninguém cobre o próprio lance: sozinha, ela gasta no máximo 29 segundos.
- **As cartas causarem as partidas sem fim.** Com os dois baralhos equilibrados, terminam 92%, contra 91% hoje.
- **A limpeza ou a verificação de saúde pesarem no banco.** Apagar 100 salas com 150 mil eventos levou 0,3 segundo, e 500 sondagens juntas, 0,1.
- **Apelidos no log de erros do banco.** Não apareceram em nenhuma das seis falhas provocadas.

Ficou como está, por decisão: a compensação para quem joga por último, a confirmação de lances altos, a espera que recomeça quando a pessoa volta à sala e os testes de navegador fora do GitHub.

## Provas

| Verificação | Resultado |
| --- | --- |
| Turno mais longo possível, decidindo sempre no último instante | Comum: de 4,5 para 2,5 minutos. Com duas duplas e três títulos livres: de 10,5 para 4,5 |
| 400 partidas com tempo gravadas no meio, metade nesta versão e metade na anterior, abertas na outra | Todas abrem e vão até o fim. O formato gravado não mudou |
| Limpeza com outro programa lendo o banco | Não espera, e termina na vez seguinte. Esperando, o jogo pararia por 5 segundos |
| Cada proteção do apagamento retirada de propósito | Os testes acusam as três |
| Tipos, lint, `npm test` e build, em uma cópia | Sem erros, 516 testes |
| `npm run test:e2e`, em uma cópia | 106 de 106: 93 em Chromium e 13 em WebKit |
| `npm run test:e2e:partida` | Vitória em 355 turnos e 1.834 eventos, com 10 páginas atualizadas, 10 navegadores reabertos, 9 reinícios do servidor e 29 conferências sem divergência. Feito antes da revisão abaixo |
| A mesma partida pela interface, em uma cópia adaptada para 20 minutos com leilão | O tempo acabou no turno 131, com uma dívida em aberto que levou à falência. 5 leilões, 7 turnos concluídos pelo jogo, 3 reinícios do servidor e 10 conferências sem divergência |

Não testado: uma partida longa com pessoas de verdade no modo com tempo, túnel real da Cloudflare e aparelho Android físico com estas mudanças.

## Revisão antes de publicar

Uma segunda passada sobre as três correções achou um defeito na terceira, que não chegou a ser publicado. A limpeza zerava por um instante a espera da conexão que todas as salas usam. Se outro programa estivesse gravando no banco nesse instante, a jogada de outra sala era recusada: 6 vezes em 12 rodadas montadas para isso. Agora a limpeza usa uma conexão própria, e foram 0 em 77.

| Verificação | Resultado |
| --- | --- |
| Backup tirado logo após a limpeza, com outro programa impedindo de esvaziar o `-wal` | A cópia sai sem nenhum apelido apagado, embora o `-wal` ainda os tenha |
| Aviso de prazo depois de um leilão ou de uma primeira decisão demorada | Aparece já em 30 segundos, sem animação e sem ser falado pelo leitor de tela. Ficou como está: é o tempo que a pessoa tem |
| Dívida de outra pessoa no meio do turno | Ela tem 90 segundos próprios, mesmo que a quem tirou a carta só restassem 30. Depois, quem está na vez recebe outros 90 |
| 20 partidas de 20 minutos com leilão entre bots, no servidor real com o relógio acelerado | Todas acabam no tempo certo, com o banco conferindo. Quatro com dívida em aberto no fim |
| Páginas abertas na versão anterior com o servidor trocado no meio da partida, e o contrário | Leilão, prazo e fim do tempo com dívida seguem as regras do servidor que está no ar, sem recarregar e sem erro |
| Prazo que falha porque o banco não grava | Tenta de novo a cada 1,5 segundo, sem intervalo crescente, com um registro no log por tentativa e por sala. Com o banco de volta, seguiu em 1,2 segundo |

Conhecido na época, e corrigido na revisão seguinte (57): se o banco falhar bem na hora em que alguém volta à sala, os relógios ficam parados até a próxima jogada.

Entraram também dois itens pedidos na revisão: o título da aba, que só avisava a vez, agora chama para o leilão e para uma proposta recebida; e `npm run db:check` diz, antes de atualizar, se todas as partidas gravadas abrem na versão nova.

# Terceira análise de 23/12/2026: relógios após uma falha e telas para quem nunca jogou

Também feita só pela documentação. Os quatro defeitos foram reproduzidos no código anterior antes de corrigir. Nenhuma regra ou valor mudou, e o formato gravado é o mesmo.

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 57 | Se o banco falhasse na hora em que alguém caía ou voltava, o relógio só se acertava na próxima jogada | A partida com tempo ficava parada, ou corria com alguém de fora | `recovery` |
| 58 | A passagem do cargo de anfitrião era tentada uma vez só | Com o banco falhando nesse instante, a sala seguia com o anfitrião ausente até alguém entrar ou sair | `recovery` |
| 59 | Cada nova tentativa de gravar um prazo escrevia no log a mesma falha | Uma hora de banco fora do ar dava 2.400 linhas por sala, e escondia o motivo | `recovery` |
| 60 | O desligamento esperava, sem prazo, por qualquer aparelho que não respondesse | Com um celular de tela bloqueada na mesa, o Ctrl+C levava 9 segundos, saía à força e o log dizia que o servidor caiu. Nenhuma jogada se perdia | `operation` |

O 60 não veio da análise: os testes de navegador, na segunda vez que rodaram no GitHub, falharam ao religar o servidor. Lá o Node é o 24, que espera até por conexões em que o navegador nada pediu. O Node 26 já fecha essas, e por isso não aparecia aqui.

O que melhorou sem ser defeito:

- **Regras dentro do jogo**, no início, no lobby e na mesa, com os valores daquela mesa e o que muda para quem conhece jogos parecidos.
- **QR Code do convite** no lobby, desenhado no próprio aparelho.
- **"Seguir sem" em dois cliques.** Um só eliminava a pessoa de vez. Iniciar com alguém ainda sem confirmar também pergunta.
- **O patrimônio em parcelas** na janela de cada jogador, e **o porquê do aluguel** no histórico e na dívida.
- **O log sem o código da sala**, que é o convite.
- **`npm run db:stats`**, para decidir valores com partidas de verdade.
- **Testes essenciais no navegador** a cada envio ao GitHub.

O que não se confirmou: "Seguir sem" ser temporário (a pessoa sai da partida) e a verificação no GitHub nunca ter rodado (roda a cada envio desde 23/12/2026).

Ficou como está, por decisão: compensação para quem joga por último e um modo mais equilibrado, que mudariam valores sem dados de pessoas; bots melhores; PostgreSQL e várias instâncias; métricas de latência; monitoramento externo, que exige uma conta; e regras contra combinação entre jogadores.

## Provas

| Verificação | Resultado |
| --- | --- |
| QR Code lido por um decodificador a partir da imagem da tela, no computador e no celular emulado | Os dois levam à sala certa |
| O passo a passo de [atualização](LOCAL_NETWORK.md#atualizar-o-jogo), em um clone: versão publicada, esta, a publicada de novo e esta outra vez | A mesma partida seguiu nas quatro, com as duas telas iguais |
| `db:stats` contra uma contagem independente de 24 partidas simuladas | Todos os números iguais |
| Desligar com um WebSocket que não responde, um pedido pela metade e um arquivo que ninguém termina de baixar | Antes: 30 segundos, e mais de 40 nos outros dois. Agora: 1 segundo |
| Tipos, lint, `npm test` e build, em uma cópia | Sem erros, 527 testes |
| `npm run test:e2e`, em uma cópia | 108 de 108: 95 em Chromium e 13 em WebKit |
| `npm run test:e2e:partida` | Vitória em 690 turnos e 3.315 eventos, com 19 páginas atualizadas, 19 navegadores reabertos, 19 reinícios do servidor e 57 conferências sem divergência. Feito antes da correção 60 |

Não testado: o QR Code com a câmera de um celular, estas telas em um aparelho físico, o túnel real da Cloudflare e uma pessoa que nunca jogou lendo as regras.

# Revisão de 24/12/2026: o que o navegador e o celular fazem com a mesa

Leitura inteira do servidor e da interface à procura de defeitos, e não a partir de uma lista. Todos foram reproduzidos por um teste antes da correção. Nenhuma regra ou valor mudou, e os formatos gravados são os mesmos.

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 61 | Dois pedidos de criar, entrar ou assistir, juntos na mesma conexão, deixavam o primeiro lugar como conectado para sempre | A sala nunca saía da memória nem era apagada, e o lobby ficava com um fantasma. Repetido de propósito, enchia o servidor | `races` |
| 62 | Com a partida aberta em duas telas, a que ficou para trás retomava o lugar sozinha quando o servidor religava ou a rede dela caía | A pessoa era expulsa da tela em que estava jogando | `resilience` |
| 63 | Com os cookies bloqueados a página nem abria. Com o armazenamento cheio, "Criar partida" nunca terminava | Jogo inacessível, sem explicação | `resilience` |
| 64 | Um acontecimento que a página não soubesse encenar parava a fila de animações | Mesa congelada, com os botões travados, até recarregar | `resilience` |
| 65 | Um título marcado em uma proposta que mudasse de mãos, ou cujo grupo ganhasse construções, não podia mais ser desmarcado | Proposta recusada sem ter como consertar: só começando de novo | `trade` |
| 66 | A limpeza dos 30 dias apagava do banco também uma sala com gente dentro | A próxima jogada falhava. A documentação da arquitetura já prometia o contrário | `rooms` |
| 67 | "Dupla! Você joga de novo" continuava na tela enquanto os dados seguintes rolavam | Ao lado de um 2 e um 4, parecia erro | Visto no aparelho |
| 68 | A correção do 61 cobria só um caminho. Sair, ser retirado, ter o lugar retomado em outra tela ou perder a plateia ainda apagava o lugar novo de uma conexão que já tivesse mudado de sala | O mesmo do 61: fantasma no lobby e sala presa na memória | `lifecycle` |

O que melhorou sem ser defeito:

- **Voltar à mesa pela tela inicial.** Ela lista as salas em que há um lugar guardado neste navegador. Antes era preciso reencontrar o convite. O token de uma sala que não existe mais é apagado do aparelho.
- **Tela acesa durante a partida**, no celular. Com ela apagada o sistema corta a conexão, e a mesa via a pessoa cair a cada espera.
- **Vibração** quando chega a vez, em um leilão e em uma dívida. Começa ligada, porque só quem segura o aparelho percebe.
- **Política de conteúdo mais estreita:** a página só se conecta a quem a entregou, e nenhum formulário tem destino.
- **Enviar convite** pela folha de compartilhar do celular, que leva direto à conversa. Só em `https`.
- **Jogar contra bots** em um clique, a partir da tela inicial.
- **Tentar de novo** quando a prévia de um convite não carrega.

## Vazamentos de memória

Não foi achado nenhum além do 61 e do 68. O 68 apareceu sorteando pedidos de sala sem esperar um pelo outro: 6 de 24 sementes deixavam sobras antes da correção, e nenhuma de 40 (8 mil pedidos) depois. A medição foi depois de forçar a coleta de lixo.

| Verificação | Resultado |
| --- | --- |
| Servidor: 420 salas com partida, bot, plateia, queda, volta e abandono | 36,1 MB depois de 60 salas e 36,8 MB depois de 420, estável nas três últimas medidas |
| Página: 48 voltas entre início, lição e replay | Os mesmos 195 ouvintes de eventos do começo ao fim, e menos de 5 KB por volta |
| Página: 133 turnos ao vivo com quatro bots, 120 janelas e 12 trocas de conexão | Estável em uns 7 MB. Os elementos param de crescer quando o histórico chega ao limite de 600 linhas |

## No Galaxy A55, pelo cabo

| Verificação | Resultado |
| --- | --- |
| Tela acesa, lida no próprio Android com o depurador desconectado | Presa durante a partida; solta ao desligar a opção e ao voltar ao início |
| Dez turnos contra um bot, com toques | 5.592 quadros: 16,7 ms na mediana, 16,9 no percentil 99, nenhum acima de 50, nenhuma tarefa longa |

## Testes desta revisão

| Verificação | Resultado |
| --- | --- |
| `npm run check` | Sem erros, 752 testes |
| `npm run test:e2e` | 139 de 140 em 30 minutos. A que falhou era uma corrida no próprio teste novo, corrigida. Os arquivos tocados pelas mudanças seguintes rodaram de novo, todos passando |
| `npm run test:visual` | A mesa igual às imagens guardadas |
| `npm run test:property -- --num-runs 3000` | As oito propriedades, sem falha |
| `npm run test:e2e:partida` | **Interrompida** no turno 732, sem vitória: duas pessoas ricas chegaram a um impasse. Até ali, 61 conferências sem divergência, 21 páginas atualizadas, 20 navegadores reabertos e 20 reinícios do servidor |

Não testado: a vibração sentida na mão (o teste confere o que a página pede ao aparelho), a tela acesa pelo túnel e em outro modelo de celular.

# Segunda rodada de 24/12/2026: prazos, carga e o fim da partida

| # | Defeito | Consequência | Teste |
| --- | --- | --- | --- |
| 69 | A estampa do fundo da vitória acabava no meio quando a página rolava | Metade da tela em azul liso, no celular e em janelas baixas | Visto na tela |
| 70 | "CR$" podia ficar sozinho no fim da linha no histórico das cartas | Valor partido em dois | `data` |
| 71 | No replay acelerado, o peão saía com os dados ainda girando | O movimento parecia não ter a ver com o número | `app` |
| 72 | O código e o estilo da página saíam do servidor sem compressão | 690 KB na primeira visita, em vez de uns 180 KB | `precompressed`, `app` |
| 73 | Com duas propostas de troca abertas, um clique duplo em "Aceitar" fechava a primeira e, no mesmo lugar, a segunda | Um negócio sem volta que a pessoa nem leu | `trade` (e2e) |
| 74 | Com "Propor o fim da partida?" aberta, a proposta de outra pessoa a escondia, e ela voltava sozinha depois da resposta | Uma janela que ninguém pediu, no meio do jogo | `ending` (e2e) |
| 75 | No ritmo rápido, a tela não acelerava se o único bot fosse o que joga por quem caiu | As animações ficavam para trás da partida | `botPace` |
| 76 | O gráfico dava como "Fora" quem chegava ao fim com patrimônio zero | Dizia que saiu quem jogou até o fim | `worthPlot`, `replay` |
| 77 | No celular, o relógio da partida com tempo só aparecia com a janela "Sala" aberta | A partida acabava sem que ninguém esperasse | `clockTime`, `rules` (e2e) |
| 78 | No celular, com um painel alto, "Decida em 25 s…" saía sem fundo por cima do tabuleiro e dos saldos | Ilegível justo quando o prazo estava acabando | conferido em fotos |
| 79 | No computador, duas propostas recebidas já empurravam "Meus títulos", "Negociar" e o histórico para fora da tela; com quinze, a página tinha sete telas de altura | O tabuleiro saía da vista ao rolar | `trade` (e2e) |
| 80 | Depois de atualizar o servidor com uma partida em curso, as páginas abertas continuavam no programa antigo | Uma jogada nova chegava a quem não a conhecia: a proposta de encerrar não aparecia para responder | `app` (e2e) |
| 81 | Se a hora do computador que hospeda voltasse, os limites de pedidos ficavam negativos | Toda a mesa ouvia "Calma!" e não jogava por tanto tempo quanto a hora voltou | `steadyClock` |
| 82 | No mesmo caso, o bot esperava a cena acabar pela hora antiga | A mesa parava na vez dele: uma hora, se a hora voltasse uma hora | `steadyClock` |
| 83 | Em um notebook, a mesa de seis mostrava o saldo de três a cinco pessoas, e o resto só rolando a lista | Para negociar era preciso procurar o saldo do outro, e quem estava na vez podia ficar escondido | `layout` (e2e) |
| 84 | Com a página traduzida pelo navegador, em um celular em outra língua, saldos e quantidade de títulos paravam de mudar na tela | A pessoa jogava olhando números velhos, sem nenhum erro | `app` (e2e), e um tradutor simulado |
| 85 | Com a letra do navegador em 150%, o notebook ficava com as três colunas espremidas, e o painel de compra, cortado | Quem enxerga mal precisava rolar um quadro minúsculo para comprar | fotos com a fonte padrão em 24 px |
| 86 | Com a letra do celular em 130% e seis na mesa, o saldo perdia o último dígito ("CR$ 12.345.50") | Um valor cortado é um valor errado | `layout` (e2e) |

O que melhorou sem ser defeito:

- **Encerrar por acordo** (seção 14 do [RULEBOOK.md](RULEBOOK.md)). Na mesa sem relógio, que é a padrão, a partida só acabava com todos falindo ou saindo.
- **O patrimônio de cada pessoa ao longo da partida**, em um gráfico, no fim e no replay.
- **Quanto falta para a sua vez**, parado no lugar enquanto a mesa anima as jogadas dos outros. Antes a área ficava vazia, e o texto piscava.
- **O aluguel de cada título** na lista, na própria e na dos outros.
- **Animações rápidas**, uma escolha de cada aparelho.

## Prazos, quedas e reinícios ao mesmo tempo

Um ensaio com o tempo correndo 60 vezes mais rápido, fora da bateria: 24 partidas com gente que demora, cai, volta e é substituída por bot, com o banco falhando e o servidor reiniciando. Foram 13710 eventos, 245 prazos vencidos, 158 leilões, 699 quedas e 71 reinícios. Nenhuma mesa parou, e em todas o dinheiro fechou e o replay deu o mesmo resultado.

## Carga

O servidor de verdade em um processo e os jogadores em outro, no mesmo computador, com quatro pessoas por sala. O tempo é o de uma jogada, do envio à confirmação.

| Salas | Pessoas | Jogadas por segundo | Mediana | 95% em até | 99% em até |
| --- | --- | --- | --- | --- | --- |
| 10 | 40 | 7 | 4 ms | 7 ms | 8 ms |
| 40 | 160 | 27 | 4 ms | 8 ms | 10 ms |
| 100 | 400 | 67 | 5 ms | 11 ms | 17 ms |
| 200 | 800 | 132 | 6 ms | 19 ms | 96 ms |

O teto fica perto de 330 jogadas por segundo, com espera de 0,2 s na mediana. O que limita é a ida ao disco a cada jogada, que é a garantia de que nada aparece antes de estar gravado (decisão 36). O uso real fica muito abaixo, e não há o que mudar.

## Testes desta rodada

| Verificação | Resultado |
| --- | --- |
| `npm run check` | Sem erros, 790 testes |
| `npm run test:e2e` | 154 de 154 em 33 minutos, no Chromium e no motor do Safari |
| `npm run test:visual` | Três imagens refeitas pelas mudanças de propósito (aluguel na lista, "Encerrar por acordo"), conferidas a olho |
| `npm run test:property -- --num-runs 3000` | As oito propriedades, sem falha, já com a proposta de encerrar |
| Mutação em `rules/ending.ts` | 59 de 59 estragos percebidos |

No Galaxy A55, com toques de verdade: seis turnos contra bots com as animações rápidas, a proposta de encerrar aceita pelos bots, o gráfico pronto em meio segundo e arrastado com o dedo sem rolar a página, e o replay com ele aberto. O código chegou em brotli, e nenhum erro na página. Dali veio o eixo que não parte sempre do zero: em uma partida curta, as linhas ficavam todas juntas no topo.

## Cliques ao acaso e memória, com as novidades

| Verificação | Resultado |
| --- | --- |
| Um "macaco" em duas telas da mesma mesa, com bots, quedas e recargas: 18.800 cliques em três partidas, no Chromium e no motor do Safari | Nenhum erro de página, texto estranho, transbordo ou mesa parada |
| Página: 15 vezes seguidas o fim por acordo, o gráfico, o replay e a revanche | De 5,8 a 6,6 MB, parando de crescer na nona; os mesmos 308 ouvintes |
| `npm run test:e2e:partida` | Do início à vitória em 24 minutos: 343 turnos, 28 conferências sem divergência, 10 páginas atualizadas, 9 navegadores reabertos e 9 reinícios. Se ninguém vencer até o turno 360, a mesa encerra por acordo, o que foi conferido à parte |
| Mutação em todas as regras | 93,9% dos estragos percebidos. Faltavam casos em `debt.ts`, `liquidation.ts` e `elimination.ts`: detido que paga por uma carta, várias pessoas devendo ao mesmo tempo, saldo exato e a escolha do que vender. As regras estavam certas em todos; com os testes novos, os três foram de 86% para 95%, e os que sobram não mudam nada |
| Mutação em `trade.ts` e `movement.ts` | De 93% para 96% e 94%. Entraram a resposta à segunda de duas propostas, a proposta a quem já saiu e cair no próprio título |
| `npm run test:e2e` | 155 de 155, no Chromium e no motor do Safari. Depois dele, uma releitura do código do dia achou os defeitos 73 a 76, e os 63 testes das telas mexidas passaram de novo |

# Terceira rodada de 24/12/2026: auditoria antes de publicar no GitHub

Uma releitura de tudo o que mudou desde o último envio, com 38 commits, e a bateria inteira repetida no fim.

| # | Defeito | Consequência | Prova |
| --- | --- | --- | --- |
| 87 | O começo de uma partida gravada ia do banco para a página como estava, sem passar pelo esquema | O replay de uma partida anterior à meta de patrimônio chegaria sem o campo dela, e a tela faria conta com um valor que não existe. Achado antes de sair daqui | `goal` (servidor) |
| 88 | Em uma mesa de seis no notebook, com relógio e meta, um saldo saía da vista | O mesmo do defeito 83, em uma combinação nova | `layout` (e2e) |

O que melhorou sem ser defeito:

- **Meta de patrimônio** (seção 14 do [RULEBOOK.md](RULEBOOK.md)), medida em 90 mil partidas simuladas: todas terminam.
- **O risco do próximo lançamento**, o **placar da sala** entre revanches e **os títulos que mais renderam**.
- **Abertura da página.** Processador seis vezes mais lento e 4G lento, mediana de sete aberturas: a primeira imagem foi de 1,83 para 0,74 segundo, e os controles ficam prontos 0,18 segundo antes.

## Rede ruim e hora trocada

| Verificação | Resultado |
| --- | --- |
| Duas telas com 0,2 a 1,2 segundo de atraso, 12 paradas, 39 quedas e disco lento | As telas batem com o banco no fim, e o dinheiro fecha. Fica só lento |
| Página aberta durante uma atualização do servidor, com service worker de verdade | Renova uma vez, em menos de 2 segundos, e a partida continua, nos dois motores |
| Relógio do computador atrasado com a mesa em jogo | Bots, limites e espera da senha seguem no ritmo certo |

## Testes desta rodada

| Verificação | Resultado |
| --- | --- |
| `npm run check` | Sem erros, 850 testes |
| `npm run test:e2e` e `npm run test:visual` | 172 de 172 em 34 minutos, no Chromium e no motor do Safari, com a comparação de imagens. Uma imagem foi refeita: agora ela mostra o risco do próximo lançamento |
| Rodada anterior dos testes de navegador, antes das últimas novidades | 161 de 162. A que falhou era do próprio teste: dados combinados que sobravam de um caso saíam no seguinte. Agora a fila é esvaziada a cada caso |
| `npm run test:property` | As oito propriedades com 1.500 casos cada, já com metas sorteadas, sem falha |
| Regra da meta estragada de três formas | Os testes acusam as três |
| Partida do caos, 42 vezes seguidas | Em 3 a mesa concordava em encerrar cedo demais para provar alguma coisa. Agora ela recusa, e as 36 partidas seguintes chegaram ao fim do ensaio |
| `npm audit` | Nenhuma vulnerabilidade conhecida |
| Procura por senhas, chaves e bancos no que foi enviado | Nada |

## O que fica para depois

- **A faixa de casas do celular mede a própria posição a cada jogada.** Com o processador seis vezes mais lento e jogadas muito mais rápidas que as reais, isso tomou 11 dos 60 segundos medidos. No uso normal não se percebe, e a troca pede tempo de observação.
- **Relógio do celular, renovação da página e meta não foram vistos no Galaxy A55.** Ele não estava conectado; as três foram conferidas em navegadores que imitam celulares.
- **Atualizações de Vite, `plugin-react`, `lucide-react` e `typescript-eslint`** saíram há menos de quatro dias e esperam assentar.
