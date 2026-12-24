# Testes

| Comando | O que roda |
| --- | --- |
| `npm test` | Regras, servidor e lógica da interface (Vitest) |
| `npm run test:e2e` | Navegadores reais (Playwright) |
| `npm run test:e2e:partida` | Uma partida inteira pela interface, com quedas e reinícios. Leva dezenas de minutos, e falha se a mesa passar 30 segundos sem uma jogada |
| `npm run simulate -- 150` | Equilíbrio econômico com bots |
| `npm run check` | Tipos, lint, testes e build |

No GitHub rodam o `npm run check` e, no navegador, só `acceptance`, `rooms` e `rules`. Se um deles falhar, o traço fica 7 dias na página da execução. O resto roda aqui, antes de enviar.

Na primeira vez, o Playwright precisa dos navegadores: `npx playwright install chromium webkit`.

## Camadas

### Regras: `packages/game-engine/test`

`TestGame` monta cenários e confere todos os invariantes depois de **cada** ação. Os dados são roteirizados; uma rolagem não prevista falha o teste.

| Arquivo | Cobre |
| --- | --- |
| `data` | 40 casas, curva econômica, 32 cartas, texto igual ao efeito, salário citado só nas cartas que podem passar pelo Início |
| `movement` | Passo exato, volta, Início, duplas, três duplas, ordem de turno |
| `property` | Compra, recusa, aluguel básico, dobrado, construído e de empresas |
| `finance` | Imposto, bônus, hipoteca, resgate, dívida, falência |
| `building` | Uniformidade, estoque, hotel, venda pela metade |
| `jail` | Visita, fiança, dupla, carta, três tentativas |
| `cards` | Cada tipo de efeito, descarte e reembaralhamento |
| `trade` | Atomicidade, hipotecados, propostas que perdem a validade, aviso de grupo completo |
| `auction` | Lances, tempo que diminui, quem não tem saldo, desistência, abandono |
| `timeout` | Prazo da decisão: quanto cada uma tem, o que pausa, o turno mais longo possível e como o jogo conclui o turno em cada fase |
| `endgame` | Tempo, patrimônio, desempate, dívida em aberto no fim (esperar não compensa), abandono |
| `highlights` | Escolha do que marcou a partida |
| `simulation` | Partidas inteiras com bots razoáveis e com jogadas aleatórias |
| `referee`, `refereeAuction` | Um juiz que não usa o código das regras relê os eventos de 360 partidas, um arquivo por modo, e compara cada cobrança, movimento, posse e fim de leilão com o texto do RULEBOOK |
| `refereeTimers` | O mesmo juiz em 120 partidas com relógio e gente que perde o prazo, e em dez situações raras montadas à mão: falência coletiva fora da vez, grupo com hotel sem casas no banco, terceira falha na detenção sem saldo, fim do tempo com dívida e com leilão |

### Servidor: `apps/server/test`

Sockets reais e um banco temporário por teste.

- `rooms`: criar, entrar, sala cheia, cor repetida, anfitrião, tirar alguém do lobby, lobby esquecido que some em 24 horas (e o que não some), origem, limites de frequência
- `game`: compra e aluguel sincronizados, fora do turno, comando repetido, clique duplo, reconexão, troca de aba, abandono, pessoa conectada e parada, prazo da decisão, fim do tempo com três dívidas da mesma carta e duas falências, reinício do servidor
- `restore`: backup e restauração com o programa de verdade, sobre `-wal` e `-shm` mais novos deixados por um processo morto à força; desfazer a restauração; jogo ligado, cópia inválida e banco danificado
- `lint`: a regra que proíbe escrita no banco fora de transação continua acusando
- `fullGame`: partidas completas pela rede, com todos os clientes e o banco idênticos no final
- `races`: disputas por vaga, apelido, título e dinheiro; quedas em cada instante de uma entrada. Roda com o banco local e com um banco lento
- `recovery`: relógios e anfitrião que se acertam sozinhos depois que o banco volta, gravação que falha, confirmação que se perde, queda na compra e na negociação, reinício no leilão, duas instâncias no mesmo banco
- `attack`: um participante falando direto com o socket, com dados adulterados, fora da vez e da fase
- `chaos`: seis clientes agindo ao mesmo tempo, com quedas, falhas de gravação e reinícios
- `database`: isolamento entre as gravações de salas diferentes; cada jogada no disco antes de seguir; apelidos apagados que somem do arquivo e do `-wal`, sem travar o jogo nem mexer na espera das outras salas; backup tirado com o `-wal` ainda cheio
- `audit`: a própria auditoria contábil, com o banco adulterado de propósito
- `address`: quem conta como um só nos limites, atrás de proxy ou não; redes IPv6 e IPv4 dentro de IPv6
- `operation`: saúde (no ar, com falha e com o banco travado), limite de conexões por IP com e sem proxy, desligamento com jogadas na fila e com aparelhos que não respondem, sinal no programa de verdade, janela do terminal fechada, programa morto de repente, defeito não tratado que vai para o log, backup, `db:check` com partidas boas, estragadas e de versão futura, `db:stats` sem apelidos nem códigos, aviso de erro na página (sem o código da sala) e seus limites, logs sem token, hash nem código da sala
- `legacy`: partidas gravadas pelo código antigo, abertas e jogadas até a vitória, inclusive uma que passou por um servidor mais velho que ela; formato que muda sem a versão subir; campos que faltam; o que é recusado; migrações em ordem; uma sala ilegível que volta quando o banco é consertado
- `sleep`: o computador do servidor dorme com a partida, a decisão ou o leilão correndo, com gente fora da sala e com o banco falhando ao acordar; hora do sistema atrasada; pausa curta que não é sono. O sono aqui é um salto na hora
- `dailyBackup` (só no Windows): o script do Agendador em uma instalação de mentira: o que ele apaga, o que guarda e o que faz se a cópia do dia falhar
- `highlights`: os mesmos destaques para quem viu tudo, quem voltou perto do fim e depois de reiniciar o servidor
- `nicknames`: apelidos que passariam por outro (caixa, acento, largura, letras de outros alfabetos), termos recusados, caracteres invisíveis e acentos empilhados e, mais importante, nomes comuns que precisam passar

`unreliableRepository.ts` simula um banco lento ou com defeito. O SQLite local grava sem ceder o laço de eventos e esconde disputas que um banco pela rede mostraria. `audit.ts` refaz saldos e posses só pelos eventos gravados.

### Interface: `apps/web/test`

- `geometry`: percurso no perímetro, sentido horário, peões sem sobreposição, medidas iguais às de `board.css`
- `describeEvent`: toda frase do histórico completa, conferida contra partidas simuladas
- `rentReason`: o valor do aluguel diz sozinho o que havia no terreno, em todos os bairros
- `tabTitle`: a quem o título da aba chama, na vez, em dívida fora da vez, no leilão e com proposta

### Navegador: `e2e`

Cada jogador em um contexto isolado, como se fosse outro aparelho.

- `acceptance`: os 20 passos da seção 26 da especificação
- `rooms`: lobby, convite, início com alguém sem confirmar, regras do jogo, seis jogadores, queda, reinício, segunda aba
- `economy`: hotel, insistir no clique depois de construir, confirmação de venda e hipoteca, negociação, leilão, detenção, falência, nova partida
- `interface`: celular, teclado, movimento reduzido (peão e botões que pedem confirmação), console limpo
- `mobile`: o fluxo completo só com toques, em cinco formatos de tela; gestão de títulos, negociação, leilão com teclado aberto, botão voltar, pinça e quatro aparelhos na mesma mesa. Em quatro formatos: vender construções até o grupo inteiro com hotel, sair da detenção (fiança, dupla e carta) e resolver dívida até pagar e até falir. Recusa botões com menos de 44 px, cobertos ou fora da tela
- `iphone`: o mesmo no motor do Safari (veja abaixo)
- `accessibility`: axe e contraste dos botões desabilitados em todas as telas, no computador e no celular; o que o leitor de tela ouve, dentro e fora das janelas; retorno do foco pelo teclado
- `multiplayer`: de 2 a 6 navegadores jogam rodadas completas; a cada rodada, todas as telas são comparadas com o banco
- `endgame`: "O que marcou a partida" comparado entre duas telas, uma delas recarregada antes do fim; aviso de cores no Samsung Internet
- `rules`: tirar alguém do lobby, seguir sem quem está parado, turno concluído pelo relógio, patrimônio ao vivo, leilão sem saldo, dívida explicada, aviso de grupo completo, dono de título hipotecado no percurso
- `network`: volta ao primeiro plano com a tela defasada e com a conexão morta, internet que volta, entrada pelo IP da rede local e o QR Code que leva a ele, redes sem WebSocket, conexão recusada pelo servidor, Chrome, Edge e Firefox instalados na mesma mesa
- `feedback`: avisos à frente das janelas, contraproposta, leilão sem atraso, título da aba, sessão em outra tela, página que quebra e volta, erro que não apaga a tela
- `layout`: texto cortado, botão coberto e rolagem lateral do celular pequeno ao monitor, com seis jogadores e nomes longos
- `full-match` (separado): do lobby à vitória

`touch.ts` guarda os fluxos que `mobile` e `iphone` compartilham. `robot.ts` joga lendo a tela e clicando, com dados sorteados de verdade.

`e2e/server.ts` sobe o servidor real com banco descartável e uma porta de controle, aberta só na própria máquina, para escolher dados e montar cenários. O servidor normal não tem essa porta nem opção que a ative.

## Celular Android de verdade

A emulação do Playwright usa o motor do computador. Ela não mostra a barra do navegador, o teclado do sistema, o gesto de voltar nem o modo escuro forçado. Para conferir em um aparelho, veja [LOCAL_NETWORK.md](LOCAL_NETWORK.md#android-pelo-cabo).

Conferido em 19/12/2026 em um Galaxy A55 (Android 17, Chrome 159), com toques reais enviados pelo ADB:

| O quê | Resultado |
| --- | --- |
| Criar sala, iniciar, lançar, comprar, encerrar, pagar aluguel, dispensar carta, vencer | Passou |
| Construir, hipotecar com confirmação, resgatar | Passou |
| Leilão com o teclado aberto, negociação enviada e aceita | Passou |
| Percurso com o dedo, tabuleiro ampliado e arrastado | Passou |
| Pinça | Passou, com dois dedos simulados no Chrome do aparelho |
| Gesto de voltar, puxar para recarregar | Passou |
| Em pé, deitado e tela cheia | Passou. O giro foi pedido pela página, não girando o aparelho |
| Túnel cortado e servidor reiniciado no meio da partida | Passou |
| Fluidez ao lançar e andar | 16,7 ms por quadro na mediana, nenhum acima de 50 ms |
| Aviso de vez por cima de uma escritura aberta (20/12/2026) | Passou |
| Mesa deitada em tela cheia, longe do recorte da câmera (20/12/2026) | Passou: 32 px de afastamento, sem rolagem |

Não conferido no aparelho: outros modelos, partida por Wi-Fi ou rede móvel, e partida no Samsung Internet. Neste último não houve partida: só medimos as cores do tabuleiro com o modo escuro ligado (abaixo). Vender construções, sair da detenção e resolver dívida pelo celular têm teste emulado em quatro formatos, não no aparelho.

**Cores no Samsung Internet 31**, medidas na tela do mesmo aparelho em 20/12/2026, com o tabuleiro aberto. Um aviso do próprio navegador escurecia a página por igual, e a conta desconta esse véu.

| Bairro | Cor certa | Faixa no CSS (antes) | Faixa no SVG (agora) |
| --- | --- | --- | --- |
| Recife e Olinda | `#f0b01e`, amarelo | `#4d1706`, marrom | `#d7a339`, amarelo |
| Salvador | `#e0542b`, laranja | `#6d1109`, vinho | `#ee7b56`, laranja |
| Maior desvio de matiz entre os oito | | 32° | 8° |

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

## Ao mudar algo

- **Regra:** teste no mecanismo, com o caso permitido e o recusado. Atualize o RULEBOOK.
- **Valor:** `npm test`, `npm run simulate -- 150` e `npm run docs:economy`.
- **Protocolo:** teste no servidor. Atualize REALTIME_PROTOCOL.
- **Tela:** teste de navegador se envolver fluxo entre jogadores.
