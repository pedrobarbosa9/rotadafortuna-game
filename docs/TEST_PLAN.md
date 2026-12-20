# Testes

| Comando | O que roda |
| --- | --- |
| `npm test` | Regras, servidor e lógica da interface (Vitest) |
| `npm run test:e2e` | Navegadores reais (Playwright) |
| `npm run test:e2e:partida` | Uma partida inteira pela interface, com quedas e reinícios. Leva dezenas de minutos |
| `npm run simulate -- 150` | Equilíbrio econômico com bots |
| `npm run check` | Tipos, lint, testes e build |

Na primeira vez, o Playwright precisa do navegador: `npx playwright install chromium`.

## Camadas

### Regras: `packages/game-engine/test`

`TestGame` monta cenários e confere todos os invariantes depois de **cada** ação. Os dados são roteirizados; uma rolagem não prevista falha o teste.

| Arquivo | Cobre |
| --- | --- |
| `data` | 40 casas, curva econômica, 32 cartas, texto igual ao efeito |
| `movement` | Passo exato, volta, Início, duplas, três duplas, ordem de turno |
| `property` | Compra, recusa, aluguel básico, dobrado, construído e de empresas |
| `finance` | Imposto, bônus, hipoteca, resgate, dívida, falência |
| `building` | Uniformidade, estoque, hotel, venda pela metade |
| `jail` | Visita, fiança, dupla, carta, três tentativas |
| `cards` | Cada tipo de efeito, descarte e reembaralhamento |
| `trade` | Atomicidade, hipotecados, propostas que perdem a validade |
| `auction` | Lances, tempo, desistência, abandono |
| `endgame` | Tempo, patrimônio, desempate, abandono |
| `simulation` | Partidas inteiras com bots razoáveis e com jogadas aleatórias |
| `referee` | Um juiz que não usa o código das regras relê os eventos de 360 partidas e compara cada cobrança, movimento e posse com o texto do RULEBOOK |

### Servidor: `apps/server/test`

Sockets reais e um banco temporário por teste.

- `rooms`: criar, entrar, sala cheia, cor repetida, anfitrião, origem, limites de frequência
- `game`: compra e aluguel sincronizados, fora do turno, comando repetido, clique duplo, reconexão, troca de aba, abandono, reinício do servidor
- `fullGame`: partidas completas pela rede, com todos os clientes e o banco idênticos no final
- `races`: disputas por vaga, apelido, título e dinheiro; quedas em cada instante de uma entrada. Roda com o banco local e com um banco lento
- `recovery`: gravação que falha, confirmação que se perde, queda na compra e na negociação, reinício no leilão, duas instâncias no mesmo banco
- `attack`: um participante falando direto com o socket, com dados adulterados, fora da vez e da fase
- `chaos`: seis clientes agindo ao mesmo tempo, com quedas, falhas de gravação e reinícios
- `database`: isolamento entre as gravações de salas diferentes
- `audit`: a própria auditoria contábil, com o banco adulterado de propósito

`unreliableRepository.ts` simula um banco lento ou com defeito. O SQLite local grava sem ceder o laço de eventos e esconde disputas que um banco pela rede mostraria. `audit.ts` refaz saldos e posses só pelos eventos gravados.

### Interface: `apps/web/test`

- `geometry`: percurso no perímetro, sentido horário, peões sem sobreposição
- `describeEvent`: toda frase do histórico completa, conferida contra partidas simuladas

### Navegador: `e2e`

Cada jogador em um contexto isolado, como se fosse outro aparelho.

- `acceptance`: os 20 passos da seção 26 da especificação
- `rooms`: lobby, convite, seis jogadores, queda, reinício, segunda aba
- `economy`: hotel, negociação, leilão, detenção, falência, nova partida
- `interface`: celular, teclado, movimento reduzido, console limpo
- `mobile`: o fluxo completo só com toques, em cinco formatos de tela; gestão de títulos, negociação, dívida, leilão com teclado aberto, botão voltar, pinça e quatro aparelhos na mesma mesa. Recusa botões com menos de 44 px
- `multiplayer`: de 2 a 6 navegadores jogam rodadas completas; a cada rodada, todas as telas são comparadas com o banco
- `network`: entrada pelo IP da rede local, redes sem WebSocket, Chrome, Edge e Firefox instalados na mesma mesa
- `feedback`: avisos à frente das janelas, contraproposta, leilão sem atraso, sessão em outra tela
- `layout`: texto cortado, botão coberto e rolagem lateral do celular pequeno ao monitor, com seis jogadores e nomes longos
- `full-match` (separado): do lobby à vitória

`robot.ts` joga lendo a tela e clicando, com dados sorteados de verdade.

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

Não conferido no aparelho: outros modelos, partida por Wi-Fi ou rede móvel, e partida no Samsung Internet. Neste último só a página inicial foi aberta: o modo escuro dele repinta o jogo. Vender construções, sair da detenção e resolver dívida pelo celular só têm teste emulado.

## Ao mudar algo

- **Regra:** teste no mecanismo, com o caso permitido e o recusado. Atualize o RULEBOOK.
- **Valor:** `npm test`, `npm run simulate -- 150` e `npm run docs:economy`.
- **Protocolo:** teste no servidor. Atualize REALTIME_PROTOCOL.
- **Tela:** teste de navegador se envolver fluxo entre jogadores.
