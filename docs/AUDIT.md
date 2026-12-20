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

- **Nunca testado:** Safari e iPhone, jogo pela internet, PostgreSQL. Android físico: conferido depois desta auditoria em um Galaxy A55 (veja [TEST_PLAN.md](TEST_PLAN.md)).
- **Conluio:** um devedor pode vender barato a alguém antes de falir, e quem abandona com dívida entrega tudo ao credor. É o que o livro permite; mudar é decisão de regra.
- **Partidas longas:** nas simulações, de 5% a 10% das partidas tradicionais com 5 ou 6 bots não terminam em 3.000 turnos. O modo com tempo resolve.
- **"O que marcou a partida"**, na vitória, usa só os eventos carregados naquela tela. Quem atualizou a página perto do fim vê menos destaques que os outros. Saldos e classificação são iguais para todos.
- **Publicação:** pendências em [DEPLOYMENT.md](DEPLOYMENT.md).

## Resultado dos testes em 19/12/2026

| Verificação | Resultado |
| --- | --- |
| `npm run check` (tipos, lint, testes e build) | Sem erros, 246 testes |
| `npm run test:e2e` | 35 de 35 |
| `npm run test:e2e:partida` | Vitória em 422 turnos e 2.118 eventos, com 12 páginas atualizadas, 12 navegadores reabertos, 11 reinícios do servidor e 35 conferências sem divergência |
| `npm audit` e `npm audit --omit=dev` | 0 vulnerabilidades |

Navegadores: Chromium do Playwright em todos os testes; Chrome 159, Edge 159 e Firefox 162 instalados, juntos em uma mesa.
