# Testes

| Comando | O que roda |
| --- | --- |
| `npm test` | Regras, servidor e lógica da interface (Vitest) |
| `npm run test:e2e` | Navegadores reais (Playwright) |
| `npm run test:e2e:partida` | Uma partida inteira pela interface, com quedas e reinícios. Leva de 10 minutos a mais de uma hora, e falha se a mesa passar 30 segundos sem uma jogada, se muitos cliques se perderem ou se a lista de construir abrir sem que saiam casas dela. Sem vitória até o turno 360, a mesa encerra por acordo |
| `npm run test:visual` | A aparência da mesa comparada com imagens guardadas |
| `npm run test:property` | As propriedades das regras com 5 mil casos cada |
| `npm run test:mutation` | Estraga as regras uma linha por vez e vê se os testes percebem. De 6 a 25 minutos |
| `npm run test:postgres` | Os testes que mais dependem do banco, em PostgreSQL |
| `npm run simulate -- 150` | Equilíbrio econômico com bots |
| `npm run docs:check` | Os links entre as páginas da documentação |
| `npm run check` | Tipos, lint, links, testes e build |

No GitHub:

- **A cada envio:** `npm run check`, `npm audit`, os testes do banco em PostgreSQL e, no navegador, só `acceptance`, `rooms` e `rules`. Se um deles falhar, o traço fica 7 dias na página da execução.
- **Em um pedido de mudança:** também a mutação das regras alteradas.
- **À noite, se houve mudança:** propriedades com 5 mil casos, mutação completa e aparência.

O resto roda aqui, antes de enviar.

Na primeira vez, o Playwright precisa dos navegadores: `npx playwright install chromium webkit`.

## Camadas

### Regras: `packages/game-engine/test`

`TestGame` monta cenários e confere todos os invariantes depois de **cada** ação. Os dados são roteirizados; uma rolagem não prevista falha o teste.

| Arquivo | Cobre |
| --- | --- |
| `data` | 40 casas, curva econômica, 32 cartas, texto igual ao efeito, salário citado só nas cartas que podem passar pelo Início |
| `movement` | Passo exato, volta, Início, duplas, três duplas, ordem de turno |
| `property` | Compra, recusa, aluguel básico, dobrado, construído e de empresas |
| `finance` | Imposto, bônus, hipoteca, resgate, dívida (também resolvida pelo jogo, igual ao que ele mostrou antes), falência |
| `building` | Uniformidade, estoque, hotel, venda pela metade; as três regras de onde construir, e a parada que vale uma construção só |
| `jail` | Visita, fiança, dupla, carta, três tentativas |
| `cards` | Cada tipo de efeito, descarte e reembaralhamento |
| `trade` | Atomicidade, hipotecados, propostas que perdem a validade, aviso de grupo completo |
| `auction` | Lances, tempo que diminui, quem não tem saldo, desistência, abandono |
| `timeout` | Prazo da decisão: quanto cada uma tem, o que pausa, o turno mais longo possível e como o jogo conclui o turno em cada fase |
| `endgame` | Tempo, patrimônio, desempate, dívida em aberto no fim (esperar não compensa), abandono |
| `startingTitles` | O sorteio do começo: mesmo patrimônio, nenhum grupo completo, a meta ajustada e nada mudado quando ele está desligado |
| `ending` | Encerrar por acordo: todos de acordo, uma recusa, a espera de uma volta, saída de quem faltava, leilão e dívida no meio, bots |
| `goal` | Meta de patrimônio: chegar e começar a vez com ela, um real a menos, quem é derrubado no meio da volta, outra pessoa com mais, abandono, relógio |
| `highlights` | Escolha do que marcou a partida |
| `simulation` | Partidas inteiras com bots razoáveis e com jogadas aleatórias |
| `tableRules` | Cada parâmetro da mesa com um valor comum e nos dois extremos; conjuntos prontos dentro dos limites; hotel depois de três casas, na compra, na venda e no estoque |
| `refereePresets` | O juiz abaixo em cada conjunto pronto e com todos os valores no mínimo e no máximo |
| `referee`, `refereeAuction` | Um juiz que não usa o código das regras relê os eventos de 360 partidas, com e sem leilão, e compara cada cobrança, movimento, posse e fim de leilão com o texto do RULEBOOK |
| `propertyBased` | Oito propriedades com turnos sorteados (veja [Propriedades](#propriedades)) |
| `edges` | O último valor que passa e o primeiro que não passa em cada regra. Nasceu dos [testes de mutação](#testes-de-mutação) |
| `festival` | Quem pode levar a festa, para onde e até quando; o que dobra e o que não; a marca na cobrança; quando ela acaba e o que o bot faz com ela |
| `styles` | Que cada jeito de jogar decide mesmo diferente dos outros na mesma mesa |
| `bot` | O que o bot compra, constrói, oferece e recusa; que ele não insiste, não oferece o que a tela chama de ruim, nunca tenta o que a regra não deixa e nunca fica preso na própria vez |
| `replay` | A partida refeita só com o começo, as ações e os sorteios dá o mesmo estado |
| `refereeTimers` | O mesmo juiz em 120 partidas com relógio e gente que perde o prazo, e em dez situações raras montadas à mão: falência coletiva fora da vez, grupo com hotel sem casas no banco, terceira falha na detenção sem saldo, fim do tempo com dívida e com leilão |

### Servidor: `apps/server/test`

Sockets reais e um banco temporário por teste.

- `rooms`: criar, com senha e com regras próprias, regra fora do limite recusada, tentativas de senha com espera, entrar, sala cheia, cor repetida, anfitrião, tirar alguém do lobby, lobby esquecido que some em 24 horas (e o que não some), origem, limites de frequência
- `game`: compra e aluguel sincronizados, fora do turno, comando repetido, clique duplo, reconexão, troca de aba, abandono, pessoa conectada e parada, prazo da decisão, fim do tempo com três dívidas da mesma carta e duas falências, reinício do servidor
- `restore`: backup e restauração com o programa de verdade, sobre `-wal` e `-shm` mais novos deixados por um processo morto à força; desfazer a restauração; jogo ligado, cópia inválida e banco danificado
- `lint`: a regra que proíbe escrita no banco fora de transação continua acusando
- `fullGame`: partidas completas pela rede, com todos os clientes e o banco idênticos no final
- `races`: uma conexão que pede dois lugares de uma vez; disputas por vaga, apelido, título e dinheiro; quedas em cada instante de uma entrada. Roda com o banco local e com um banco lento
- `recovery`: relógios e anfitrião que se acertam sozinhos depois que o banco volta, gravação que falha, confirmação que se perde, queda na compra e na negociação, reinício no leilão, duas instâncias no mesmo banco; a proposta de encerrar atravessando um reinício e uma resposta perdida
- `attack`: um participante falando direto com o socket, com dados adulterados, fora da vez e da fase
- `fuzz`: cada campo de cada mensagem trocado por lixo (tipo errado, texto gigante, `NaN`, infinito, negativo, fração, `null`, campo a mais), misturas sorteadas, eventos inexistentes ou sem resposta e pacotes crus. O servidor recusa com uma frase, não conta nada de dentro, e a mesma conexão segue jogando
- `chaos`: seis clientes agindo ao mesmo tempo, com quedas, falhas de gravação e reinícios
- `lifecycle`: pedidos de sala sorteados e cruzados (criar, entrar, assistir, voltar, sair, retirar, cair), com o banco lento e falhando; no fim, cada conexão ocupa só o lugar que é dela, e nenhum lugar sobra depois que todos caem
- `precompressed`: cada navegador recebe o código na compressão que entende, com o tipo e o cache do original
- `database`: isolamento entre as gravações de salas diferentes; cada jogada no disco antes de seguir; apelidos apagados que somem do arquivo e do `-wal`, sem travar o jogo nem mexer na espera das outras salas; backup tirado com o `-wal` ainda cheio
- `audit`: a própria auditoria contábil, com o banco adulterado de propósito
- `address`: quem conta como um só nos limites, atrás de proxy ou não; redes IPv6 e IPv4 dentro de IPv6
- `passwordGate`: dias de tentativas de senha com o relógio acelerado, de um endereço e de muitos, inclusive com o truque de acertar em uma sala própria
- `upgrade`: conexões que caem no meio do aperto de mão não derrubam o servidor
- `operation`: saúde (no ar, com falha e com o banco travado), limite de conexões por IP com e sem proxy, desligamento com jogadas na fila e com aparelhos que não respondem, sinal no programa de verdade, janela do terminal fechada, programa morto de repente, defeito não tratado que vai para o log
- `maintenance`: os scripts de operação de verdade: backup, `db:prune` (o que sai, o que fica, simulação e falta de confirmação), ensaio de restauração com cópia boa, estragada, velha e sem cópia, `db:check` com partidas de cada conjunto de regras, boas, estragadas e de versão futura, evento ilegível e regras de sala ilegíveis, `db:stats` sem apelidos nem códigos
- `observability`: cabeçalhos de segurança, `robots.txt` e `security.txt`, métricas (valores, nada sobre quem joga, recusa de proxy e túnel, token), sala solta da memória que volta inteira, aviso de erro na página e seus limites, logs sem token, hash, código da sala nem apelido
- `protocol`: cada aviso do servidor provocado de verdade e conferido com o esquema dele, orçamento do estado, compressão, um aviso por jogada, conexão que não lê o que recebe. O `TestClient` de todos os outros arquivos faz a mesma conferência
- `legacy`: partidas gravadas pelo código antigo, abertas e jogadas até a vitória, inclusive uma que passou por um servidor mais velho que ela; formato que muda sem a versão subir, do estado e dos eventos; eventos de antes de haver versão, que viram histórico e destaques; evento desconhecido, estragado ou do futuro, que é pulado e vai para o log; campos que faltam; o que é recusado; migrações em ordem; uma sala ilegível que volta quando o banco é consertado
- `sleep`: o computador do servidor dorme com a partida, a decisão ou o leilão correndo, com gente fora da sala e com o banco falhando ao acordar; hora do sistema atrasada; pausa curta que não é sono. O sono aqui é um salto na hora
- `steadyClock`: a hora do sistema volta ou avança uma hora, e nem os limites de pedidos nem os bots percebem
- `score`: o placar da sala por três revanches, com reinícios entre elas e com a confirmação do fim perdida
- `goal`: a meta escolhida na sala, depois de um reinício e no replay; e o replay de uma partida de antes de ela existir
- `dailyBackup` (só no Windows): o script do Agendador em uma instalação de mentira: o que ele apaga, o que guarda e o que faz se a cópia do dia ou a limpeza falhar
- `highlights`: os mesmos destaques para quem viu tudo, quem voltou perto do fim e depois de reiniciar o servidor
- `bots`: bot no lobby e no lugar de quem caiu, partidas inteiras só com o ritmo deles acelerado, a mesma jogada com o baralho embaralhado de outro jeito, recusa das regras que não para a mesa
- `botStreak`: o ritmo de um bot que constrói um grupo inteiro, e a pausa que volta no assunto seguinte
- `audience`: plateia sem segredo nem poder, senha, limite, queda, sala fechada e acabada; reações e seus limites; o replay refeito dá o mesmo estado, só depois do fim, inclusive com relógio, sono e reinício no meio. `chaos`, `sleep`, `recovery`, `fullGame` e `bots` também refazem o replay do que jogaram
- `push`: quem é avisado do quê e quem não é, inscrição que some do banco, falha do serviço que não atrapalha a jogada nem leva o endereço para o log, aviso dos 30 segundos, endereços recusados, configuração pela metade. O serviço de push é de mentira: nenhum teste envia nada
- `nicknames`: apelidos que passariam por outro (caixa, acento, largura, letras de outros alfabetos), termos recusados, caracteres invisíveis e acentos empilhados e, mais importante, nomes comuns que precisam passar

`unreliableRepository.ts` simula um banco lento ou com defeito. O SQLite local grava sem ceder o laço de eventos e esconde disputas que um banco pela rede mostraria. `audit.ts` refaz saldos e posses só pelos eventos gravados.

### Interface: `apps/web/test`

- `geometry`: percurso no perímetro, sentido horário, peões sem sobreposição, medidas iguais às de `board.css`
- `describeEvent`: toda frase do histórico completa, conferida contra partidas simuladas
- `streakText`: obras, vendas e hipotecas seguidas contadas de uma vez, e o plano de "Resolver por mim"
- `tradeValue`: o preço de que parte uma proposta
- `licenses`: a página de licenças traz cada pacote uma vez, com o texto que a licença exige
- `rentReason`: o valor do aluguel diz sozinho o que havia no terreno, em todos os bairros e com quaisquer regras da mesa
- `help`: a ajuda de cada painel com os valores da mesa, em qualquer conjunto de regras; cada dica uma vez só
- `lesson`: a lição do começo ao fim, com tudo o que não é o próximo passo recusado, e a mesa sempre igual
- `replay`: ir, voltar e pular por jogada e por turno; arquivo adulterado, de outra versão ou que não é replay; o patrimônio de cada pessoa em cada jogada
- `moment`: o que vira cartão no meio da tela, para quem, e quem deu e recebeu em cada caso
- `serverClock`: a hora do servidor deduzida de mensagens que demoram, com qualquer rede
- `shortcuts`: as trocas que fecham um grupo, e as que ficam de fora
- `record`: "Minhas partidas": uma partida conta uma vez, cada conquista no limite exato dela, registro estragado, nenhum apelido guardado
- `medals`: a medalha de cada pessoa no fim, sem dono repetido nem empate
- `ending`: quando só restam bots em jogo
- `buildAdvice`: o que falta para construir no fim do turno, e a troca que já vem pronta
- `titleIncome`: os títulos que mais renderam, inclusive os que trocaram de mãos
- `worthPlot`: escala, traço e marcas do gráfico do patrimônio
- `cardArt`: toda carta tem um desenho, e nenhum se repete
- `palette`: as cores dos jogadores não se confundem entre si, e a tinta se lê sobre todas
- `devServer`: o servidor de desenvolvimento não entrega nada fora das pastas da página
- `moneyFlight`: quantas cédulas voam por valor
- `presence`: a queda curta não vira aviso, e a volta só é contada a quem soube da saída
- `turnQueue`: quantos turnos faltam para a vez de cada um
- `savedSessions`: os lugares guardados no navegador, em ordem, e quando somem; tudo com o armazenamento recusado
- `sound`: o que soa, para quem, e uma vez só
- `music`, `playlist`, `preferences`: dois aparelhos com relógios diferentes na mesma música e no mesmo ponto, o clima de cada momento, quando nada é baixado, silenciar e voltar; a sala abre com o começo de uma música, e nenhuma abre mais salas que as outras
- `tabTitle`: a quem o título da aba chama, na vez, em dívida fora da vez, no leilão e com proposta

### Navegador: `e2e`

Cada jogador em um contexto isolado, como se fosse outro aparelho.

- `acceptance`: os 20 passos da seção 26 da especificação
- `rooms`: lobby, convite, senha (criar, errar, acertar, trocar e tirar), sala criada em cada conjunto de regras e personalizada, início com alguém sem confirmar, regras do jogo, seis jogadores, queda, reinício, segunda aba
- `economy`: hotel, insistir no clique depois de construir, confirmação de venda e hipoteca, negociação, leilão, detenção, falência, nova partida
- `interface`: celular, teclado, movimento reduzido (peão e botões que pedem confirmação), nada se animando para sempre com a mesa parada, cédulas do aluguel, console limpo
- `mobile`: o fluxo completo só com toques, em cinco formatos de tela; gestão de títulos, negociação, leilão com teclado aberto, botão voltar, pinça e quatro aparelhos na mesma mesa. Em quatro formatos: vender construções até o grupo inteiro com hotel, sair da detenção (fiança, dupla e carta) e resolver dívida até pagar e até falir. Recusa botões com menos de 44 px, cobertos ou fora da tela
- `iphone`: o mesmo no motor do Safari (veja abaixo)
- `accessibility`: axe e contraste dos botões desabilitados em todas as telas, no computador e no celular; o que o leitor de tela ouve, dentro e fora das janelas; retorno do foco pelo teclado
- `multiplayer`: de 2 a 6 navegadores jogam rodadas completas; a cada rodada, todas as telas são comparadas com o banco
- `endgame`: "O que marcou a partida" comparado entre duas telas, uma delas recarregada antes do fim; aviso de cores no Samsung Internet
- `build`: o conselho do fim do turno, a troca que ele abre e a construção depois dela; casas em sequência na mesma lista; nada na tela diz se a troca é boa; construir onde se para e em qualquer terreno; a festa que sai da Praça Livre, escolhida ou deixada passar; os títulos do começo
- `ending`: a proposta de encerrar em três aparelhos, recusada e depois aceita; contra bots; quem faliu e encerra a mesa só de bots, com a tela de fim aberta em quem venceu; "Minhas partidas" e as conquistas novas
- `goal`: chegar à meta, os avisos, a volta que falta e a vitória, em um computador e um celular
- `rules`: tirar alguém do lobby, seguir sem quem está parado, turno concluído pelo relógio, patrimônio ao vivo, leilão sem saldo, dívida explicada, aviso de grupo completo, dono de título hipotecado no percurso
- `network`: volta ao primeiro plano com a tela defasada e com a conexão morta, internet que volta, entrada pelo IP da rede local e o QR Code que leva a ele, redes sem WebSocket, conexão recusada pelo servidor, Chrome, Edge e Firefox instalados na mesma mesa, o relógio do leilão com a hora do aparelho errada e um aviso atrasado
- `windows`: abre tudo o que abre uma janela, uma dentro da outra, no computador e no celular. Esc fecha só a de cima, e o foco volta para a página
- `app`: instalável (manifesto e ícones do tamanho que dizem), abre sem rede e volta sozinha, preferências guardadas, piso da mesa, padrões realçados, avisos que só pedem permissão depois de um clique e chegam a quem não está olhando; o peso da primeira visita
- `audio`: nada baixado na tela inicial, ligado na mesa, um toque silencia e a escolha fica, dois navegadores na mesma música, e o que toca sem os arquivos. Os outros testes rodam em silêncio
- `audience`: assistir do lobby ao fim, com queda; sala fechada; reação que some; replay revisto, salvo e aberto sem servidor; imagem do resultado sem o código da sala; o gráfico do patrimônio e os títulos que mais renderam
- `bots`: partida contra bots pela tela, em um clique desde a tela inicial, e bot no lugar de quem caiu
- `lesson`: "Aprender jogando" do começo ao fim, no computador e no celular
- `help`: a dica que aparece uma vez por navegador, sem janela, sem tomar o foco e sem impedir a jogada; desligar e pedir de volta; o "?" de cada painel pelo teclado, com o foco devolvido
- `feedback`: avisos à frente das janelas, contraproposta, leilão sem atraso, título da aba, sessão em outra tela, página que quebra e volta, erro que não apaga a tela
- `resilience`: a tela deixada para trás que não toma o lugar de volta, armazenamento bloqueado e cheio, acontecimento que a página não sabe encenar, volta à mesa pela tela inicial
- `trade`: título que muda de mãos, ou cujo grupo ganha construções, enquanto a proposta é montada; os atalhos que fecham um grupo; a placa "Vende-se", do recado à venda
- `handheld`: tela acesa, vibração e envio do convite, com o aparelho imitado: quando pede, quando solta e quando não faz nada
- `layout`: texto cortado, botão coberto e rolagem lateral do celular pequeno ao monitor, com seis jogadores e nomes longos, na mesa e em cada janela de consulta; a compra inteira à vista em janelas baixas e estreitas de computador
- `visual` (separado): a aparência da mesa comparada com imagens guardadas (veja [Aparência](#aparência))
- `full-match` (separado): do lobby à vitória, na mesa com festa

`touch.ts` guarda os fluxos que `mobile` e `iphone` compartilham. `robot.ts` joga lendo a tela e clicando, com dados sorteados de verdade.

`e2e/server.ts` sobe o servidor real com banco descartável e uma porta de controle, aberta só na própria máquina, para escolher dados e montar cenários. O servidor normal não tem essa porta nem opção que a ative.

## Propriedades

`propertyBased` sorteia uma mesa (jogadores, regras, títulos, construções, saldos) e turnos de 5 a 20 ações, e confere o que precisa valer sempre:

1. nenhuma sequência de ações quebra os invariantes, a fase nem o total de dinheiro;
2. a mesa só fica mais rica ou mais pobre pelo que o livro diz, e a carta vale o que está escrito nela;
3. o juiz, que não usa o código das regras, concorda com cada evento, em qualquer mesa;
4. o que a tela oferece, as regras aceitam;
5. sempre há o que fazer: a mesa não trava;
6. a mesma ação, com o mesmo sorteio e a mesma hora, dá o mesmo resultado, e não toca no estado de antes;
7. acertar de novo os relógios que já estão certos não muda nada;
8. uma ação sem sentido é recusada com explicação, ou deixa a mesa inteira, e nunca quebra.

O `npm test` experimenta 200 casos por propriedade. `npm run test:property -- --num-runs 5000` experimenta mais, e o GitHub faz isso à noite. Uma falha mostra a semente e o caso já reduzido ao menor que ainda falha: repita com `--seed`.

Em fast-check 5, `fc.assert` devolve uma promessa. **Sem `await`, o teste passa sempre.**

## Testes de mutação

Cobertura diz que uma linha rodou, e não que alguém notaria um erro nela. `npm run test:mutation` estraga uma linha das regras por vez e vê se algum teste falha. A nota é a parte dos estragos percebidos.

| Onde | Nota em 25/12/2026 | Bom | Mínimo |
| --- | --- | --- | --- |
| `src/rules` | 96% | 85% | 70% |
| `src/data` | 87%, em 24/12 | 75% | 50% |

- Demora de 6 a 25 minutos, conforme quanto do processador se deixa para ela. O padrão é metade (`--concurrency` muda). Um arquivo só: `npm run test:mutation -- --mutate src/rules/jail.ts`. O relatório fica em `packages/game-engine/reports/mutation/index.html`.
- Ficam de fora o juiz, a simulação e as propriedades, que levariam horas repetidos a cada estrago. Eles também percebem erros, então a proteção real é maior que a nota.
- Textos não são trocados: quase todos são nomes fechados, que o compilador confere, ou mensagens.
- Em `src/data` a exigência é menor, porque o Stryker não troca números. Quem protege as tabelas é o arquivo `data`, que as compara com o texto das cartas e a curva de preços.
- Parte do que sobra não é falha de teste: são conferências repetidas de propósito, em que tirar uma ainda deixa a outra.
- No GitHub, um pedido de mudança testa só as regras que alterou, e a noite testa todas.

## Aparência

`npm run test:visual` compara nove imagens: começo, meio e fim no computador, peões juntos e detidos, celular inteiro e ampliado, a compra e a escritura. Apelidos, saldos, histórico e código da sala ficam cobertos, e nada se move. A tolerância é de 400 pontos: um peão uma casa adiante troca mais de mil.

No motor do Safari que o Playwright traz para o Windows, os dados aparecem achatados, com uma face só: ele não desenha em três dimensões, nem uma cena mínima feita à parte. Não é defeito do jogo. No iPhone eles devem aparecer inteiros, porque o Safari dele desenha em três dimensões, mas ninguém conferiu em um. O resto da mesa, dos raios à paisagem, sai igual ao Chrome.

- Mudou a aparência de propósito? `npm run test:visual -- --update-snapshots`, **olhe cada imagem** e guarde-as junto com a mudança.
- As imagens são do Chromium no Windows. Em outro sistema as letras saem diferentes, e por isso a tarefa do GitHub roda em Windows.
- Safari e Firefox, só para olhar: `npx playwright test --project=visual-webkit --update-snapshots`. Essas imagens não vão para o repositório.

## PostgreSQL

O jogo roda em SQLite. `npm run test:postgres` roda `recovery`, `races`, `database` e `legacy` em um PostgreSQL, indicado em `TEST_POSTGRES_URL`, para que nada no servidor passe a contar com o SQLite sem que se perceba. Cada teste usa um esquema próprio, criado a partir de `prisma/schema.prisma` e apagado no fim. Use um banco vazio.

- Os testes sobre o arquivo do SQLite (`-wal`, apagar de verdade, gravar no disco antes de seguir) são pulados.
- **O que foi conferido:** em 24/12/2026, os quatro arquivos passaram no GitHub com o PostgreSQL 16 e várias conexões (85 testes, 5 pulados).
- **O que falta:** o jogo inteiro, com o servidor de verdade, nunca rodou nele.

## Memória do servidor

Medida em 26/12/2026 com um teste avulso, que não ficou no projeto: 14 rodadas de 50 salas, cada uma com duas pessoas, um bot e alguém na plateia. Elas compram, constroem, negociam e penduram placas; um terço termina por acordo e joga a revanche. Depois todos saem, a limpeza passa e o coletor de lixo roda.

- A memória em uso estabiliza em 42 MB a partir da sexta rodada. Foram 700 salas e 13.590 turnos, sem nada preso.
- Uma sala vazia, à espera da limpeza, ocupa uns 20 KB.

Ao refazer, conte também as jogadas aceitas. Na primeira versão deste teste os dados eram recusados, e a curva saiu plana do mesmo jeito.

## Gestos ao acaso

Em 26/12/2026, um teste avulso apertou ao acaso o que estivesse habilitado, com "voltar", F5, quedas de rede, rolagem e textos estranhos no meio. Foram uns 44 mil gestos, no computador e em telas de celular em pé e deitada: na mesa com bots, no meio da partida com casas e hipotecas, e pelo resto do site.

- Nenhum erro de página, tela de falha, texto como "undefined" nem página mais larga que a tela, e a mesa nunca travou.
- Para saber que ele enxergava, três defeitos foram plantados, e os três foram acusados.

## Celular Android de verdade

A emulação do Playwright usa o motor do computador. Ela não mostra a barra do navegador, o teclado do sistema, o gesto de voltar nem o modo escuro forçado. Para conferir em um aparelho, veja [HOSTING.md](HOSTING.md#android-pelo-cabo).

O aparelho usado é um Galaxy A55, com Android 17 e Chrome 159. A última vez foi em 27/12/2026:

| O quê | Resultado |
| --- | --- |
| Partida contra bots, com aluguel, construção e troca | Sem erro no console |
| Fluidez | 60 quadros por segundo, também na virada do dia para a tarde e a noite; o pior quadro levou 67 ms |
| Mesa parada na própria vez | 37 ms de processador por segundo enquanto o peão balança, e 13 depois que ele descansa. Eram 335 até este dia: o peão era um SVG animado sem fim |
| Início e lobby parados | De 1 a 6 ms por segundo |
| Leilão aberto, com lances de bots | 89 ms por segundo |
| Partida com relógio, fim do turno, negociação e títulos abertos | De 32 a 57 ms por segundo |
| Memória da página | Estável em uns 4 MB |
| A tela de fim abre em quem venceu | Passou |
| "Resolver por mim" em uma dívida, com toques | Passou; 1,5 s da confirmação ao fim da cena |
| Bot constrói 6 vezes seguidas | 2,4 s, um cartão só, sem perder quadros |
| Efeitos e música | O aparelho os toca depois do primeiro toque. Ao lado de outro aplicativo, ninguém conferiu |

Em dezembro também passaram nele, com toques reais: criar sala, comprar, leilão com o teclado aberto, negociação, hipoteca, pinça, gesto de voltar, mesa deitada em tela cheia, túnel cortado e servidor reiniciado no meio da partida.

**Não conferido:** outros modelos, partida por rede móvel e partida no Samsung Internet. Neste, o modo escuro repinta a página: as faixas dos bairros mantêm a cor por serem SVG (decisão 27).

## Safari do iPhone, só no motor

**Nenhum iPhone foi usado.** O projeto `iphone` do Playwright roda o WebKit, o motor do Safari, em tamanhos de iPhone: 390×664 e 750×340 (iPhone 14), 375×667 (iPhone SE) e 320×568 (SE original, ou um atual com zoom de tela).

| Verificado no WebKit | Como |
| --- | --- |
| Convite, lobby, turnos, compra, aluguel e janelas, nos quatro tamanhos | Só com toques |
| Vender construções, detenção, dívida e falência | Só com toques |
| Lance e negociação com o teclado cobrindo a página | Teclado **imitado**: o teste troca o que o `visualViewport` informa, com as alturas de um iPhone |
| Janelas inteiras na tela, foco de volta a quem abriu | O Safari não dá foco a botões tocados; a página guarda quem foi |
| Segurar o dedo não seleciona texto; campos com 16 px ou mais | Estilo calculado. Abaixo de 16 px o iOS amplia a página ao focar |

O que esse motor não mostra, e só um aparelho diria: o teclado de verdade e a barra de atalhos, as barras do Safari que somem ao rolar, o recorte da câmera (a mesa deitada se afasta dele, sem teste), o gesto de voltar pela borda, puxar para recarregar e a aba suspensa em segundo plano. A versão mínima esperada é o iOS 16.4, por causa do CSS.

## Avisos fora da tela, com um limite

O Chromium do Playwright recusa toda notificação e não tem serviço de push. Os testes trocam essas duas pontas: a inscrição é inventada na página, e o teste confere o que o service worker **pediu** para mostrar. O que ninguém conferiu ainda é um aviso de verdade chegando a um aparelho pelo Google, pela Mozilla, pela Microsoft ou pela Apple. Isso exige `https`, as chaves `VAPID_*` e um celular.

## Ao mudar algo

- **Regra:** teste no mecanismo, com o caso permitido e o recusado. Atualize o [RULEBOOK](RULEBOOK.md).
- **Valor:** `npm test`, `npm run simulate -- 150` e `npm run docs:economy`.
- **Protocolo:** teste no servidor. Atualize o [REALTIME_PROTOCOL](REALTIME_PROTOCOL.md).
- **Tela:** teste de navegador se envolver fluxo entre jogadores, e `npm run test:visual` se mudar a mesa.
