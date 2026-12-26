# Arquitetura

```
packages/shared        tipos do domínio, schemas Zod, protocolo, marca, dinheiro
      ▲
packages/game-engine   regras puras: (estado, ação, rng, agora) → { estado, eventos }
      ▲          ▲
apps/server    apps/web
```

As setas apontam para as dependências. Servidor e interface não se conhecem: só compartilham o protocolo e as consultas do mecanismo.

## Mecanismo de regras

`packages/game-engine` não usa relógio, rede, disco nem `Math.random` (o lint impede). Recebe tudo de fora, por isso é determinístico e testável.

| Pasta | Conteúdo |
| --- | --- |
| `data/` | Tabuleiro, títulos, cartas e conjuntos de regras |
| `core/` | Rascunho transacional, consultas, dados e temporizadores |
| `rules/` | Uma regra por arquivo |
| `applyAction.ts` | Entrada das ações de jogadores e do sistema |
| `availableActions.ts` | O que cada um pode fazer agora, e por que não pode |
| `invariants.ts` | Verdades que nenhuma jogada pode quebrar |
| `bot/` | O bot que joga à mesa e na simulação: `odds` (onde mais se para), `worth` (quanto vale), `dealing` (trocas), `spending` (compras, lances, obras), `memory` (o que já propôs), `tuning` (os pesos) e `styles` (os pesos de cada jeito de jogar) |
| `replay.ts` | Anota os sorteios de uma partida e a refaz a partir das ações |
| `testing/` | Jogadas aleatórias, dados roteirizados e cenários |

**Transição.** Cada ação trabalha em uma cópia (`Draft`). Se uma regra recusa, a cópia é descartada e o estado original continua intacto. Isso torna toda ação atômica.

**Verificar e executar.** Cada ação tem um `checkX` que devolve `null` ou a violação. A execução chama o mesmo `checkX` que a interface usa para habilitar botões, então os dois não divergem.

**Máquina de fases.** Só `settle()` decide a próxima fase, sempre na mesma prioridade:

```mermaid
flowchart TD
  start([settle]) --> last{Resta uma pessoa?}
  last -- sim --> over[GAME_OVER]
  last -- não --> agreed{Todos concordaram<br/>em encerrar?}
  agreed -- sim --> over
  agreed -- não --> debt{Dívida sem saldo?}
  debt -- sim --> DEBT_RESOLUTION
  debt -- não --> auction{Leilão aberto?}
  auction -- sim --> AUCTION
  auction -- não --> ending{Turno encerrado<br/>ou quem jogava saiu?}
  ending -- sim --> next[Começa o turno do próximo] --> goal{Começou na meta<br/>de patrimônio?}
  goal -- sim --> over
  goal -- não --> offer
  ending -- não --> offer{Título livre<br/>esperando resposta?}
  offer -- sim --> WAITING_FOR_PURCHASE_DECISION
  offer -- não --> rolled{Já lançou os dados<br/>e não tirou dupla?}
  rolled -- sim --> PROPERTY_MANAGEMENT
  rolled -- não --> jailed{Detido?}
  jailed -- sim --> JAIL_DECISION
  jailed -- não --> WAITING_FOR_ROLL
```

Antes de perguntar pela dívida, `settle()` cobra as que o saldo já cobre. Depois do relógio esgotado, quem encerra a partida é `finishByCount`, chamada direto pela ação `TIME_UP`, sem passar por aqui.

Rolar, mover e resolver a casa são etapas internas de uma mesma transição. O cliente as recebe como eventos para animar, mas a partida nunca fica parada nelas.

## Servidor

```mermaid
sequenceDiagram
  participant P as Página
  participant G as gateway
  participant S as Fila da sala
  participant M as Mecanismo
  participant B as Banco
  participant T as Toda a mesa
  P->>G: game:action { requestId, expectedStep, action }
  Note over G: frequência e formato (Zod)
  G->>S: RoomStore.run(código, tarefa)
  Note over S: já executado? passo antigo?
  S->>M: applyAction(estado, quem, ação, sorteio, hora)
  M-->>S: estado novo e eventos, ou RuleError
  Note over S: findInvariantViolations
  S->>B: estado, eventos, comando e passo, se a versão for a anterior
  B-->>S: gravado
  S->>T: game:update com o estado público
  S-->>P: { ok: true }
  Note over S: avisos fora da tela, bots e próximo prazo
```

Uma recusa em qualquer ponto volta para quem pediu como `{ ok: false, error }`, e a mesa não fica sabendo.

O banco:

```mermaid
erDiagram
  Room ||--o{ RoomPlayer : "lugares"
  Room ||--o{ Game : "partidas"
  RoomPlayer ||--o{ PushTarget : "avisos ligados"
  Game ||--o{ GameEvent : "histórico"
  Game ||--o{ GameStep : "replay"
  Game ||--o{ ProcessedCommand : "já executados"
  Room {
    string id PK
    string code UK "o convite"
    string settings "JSON"
    string passwordHash "scrypt ou nulo"
    string currentGameId
  }
  RoomPlayer {
    string id PK
    string name
    string tokenHash UK "SHA-256"
    boolean hasLeft
    boolean isBot
  }
  PushTarget {
    string playerId PK
    string endpoint PK
  }
  Game {
    string id PK
    int version "trava otimista"
    string state "JSON, com a ordem dos baralhos"
  }
  GameEvent {
    string gameId PK
    int seq PK
    string payload "JSON"
  }
  GameStep {
    string gameId PK
    int version PK
    string payload "ação, hora e sorteios"
  }
  ProcessedCommand {
    string gameId PK
    string playerId PK
    string requestId PK
  }
```

Apagar uma sala leva tudo o que está ligado a ela. O código e os apelidos só existem em `Room`, `RoomPlayer`, no estado e no primeiro passo da partida.

| Peça | Papel |
| --- | --- |
| `sockets/gateway.ts` | Conexões, identidade e padronização das respostas |
| `rooms/roomService.ts` | Entrar, sair, anfitrião, início, abandono |
| `game/gameService.ts` | Aplica ações, relógios, grava e publica |
| `game/botPlayer.ts` | Joga pelos bots, na fila da sala |
| `game/tableNotices.ts`, `services/push.ts` | Decidem quem avisar fora da tela e entregam o aviso |
| `middleware/clientError.ts` | `POST /api/client-error`: registra no log um erro da página, sem o código da sala |
| `middleware/metrics.ts`, `services/metrics.ts` | `GET /metrics`: números de funcionamento, sem nada sobre quem joga |
| `rooms/roomStore.ts` | Salas em memória, carregadas do banco sob demanda |
| `database/roomRepository.ts` | Persistência com Prisma |
| `database/gameState.ts` | Única porta entre o JSON gravado e o jogo: migra, completa e confere |
| `services/clockWatch.ts` | Percebe que o computador dormiu ou teve a hora acertada |
| `services/steadyClock.ts` | Tempo que só anda para a frente, para esperas que vivem só na memória |

**Limite por endereço.** As conexões são contadas no transporte, antes do jogo: uma que nunca se apresenta também ocupa o servidor. `middleware/address.ts` decide o endereço de quem conecta, para este e para os limites de tentativa.

**Fila por sala.** Cada sala executa uma tarefa por vez. Não há duas ações lendo o mesmo estado. O acesso é sempre por `RoomStore.run(código, tarefa)`: se a sala for descartada enquanto a tarefa espera, ela recomeça com a versão vigente. Entre duas tarefas o laço de eventos dá uma volta, para a resposta da primeira sair antes dos avisos da segunda.

**Salas na memória.** Ficam as com gente e as usadas há pouco. Uma vazia sai depois de 30 minutos, ou antes, se a memória passar de `MAX_LOADED_ROOMS` (200): saem as usadas há mais tempo. Uma sala com alguém conectado nunca sai, mesmo acima do limite. O que sai já está gravado e volta inteiro quando alguém o procura.

**Peso das mensagens.** O estado vai inteiro a cada jogada. Com seis pessoas no fim da partida são menos de 8 KB, e um teste falha se passar de 20 KB: o que cresce sem fim, como o histórico, não pode morar nele. Viaja comprimido, em cerca de um quarto do tamanho. Uma conexão que acumula 64 mensagens sem receber é fechada, e ao voltar recebe um retrato só.

**Gravação.** Estado, eventos e comando executado entram em uma transação só, condicionada à versão anterior. Se ela falha, a memória volta ao que era e ninguém é avisado de nada.

**Modo WAL.** O banco são até três arquivos: `rota.db`, `rota.db-wal` (as últimas jogadas) e `rota.db-shm`. `connectDatabase` liga o modo e exige que cada jogada chegue ao disco antes de seguir. Ao desligar, tudo volta para o primeiro. O backup sai sempre em um arquivo só.

**Gravação incerta.** Um erro não prova que nada foi gravado: a confirmação pode ter se perdido. Por isso, depois de qualquer falha o servidor relê a partida do banco antes da próxima jogada. Se o banco estiver à frente, a memória adota o que está lá e todos recebem.

**Toda escrita em transação.** As salas dividem uma conexão com o SQLite, e o adaptador só isola transações entre si. Um comando avulso cairia na transação aberta por outra sala. Para um comando só, use `$transaction((tx) => ...)`: o Prisma executa uma lista de um item sem abrir transação. O lint recusa as duas formas erradas, e um teste confere que ele continua recusando.

**Passos para o replay.** Cada transição grava também a ação, a hora e os números sorteados (`GameStep`), na mesma transação do estado. Os relógios param e voltam por ações do sistema, que também são passos; a única parada sem ação, a de quem religa o servidor, vai em `pausedAt` no passo seguinte. Todo teste de servidor que joga uma partida refaz o replay dela e exige o mesmo estado final (`replayProblems`).

**Quem assiste.** `Room.spectators` guarda só as conexões. Elas recebem o que o canal da sala recebe e não entram em `connected`, então não fazem relógio correr.

**Avisos fora da tela.** `TableNotices` roda depois de `publish`, sem ninguém esperar por ele: uma falha vira uma linha no log. O alarme dos 30 segundos é outro temporizador da sala, refeito junto com os prazos.

**Destaques da vitória.** São escolhidos uma vez, no fim, entre todos os eventos gravados (`selectHighlights`), e vão na mesma mensagem da vitória. Não ficam no `GameState` porque são derivados: partidas antigas já encerradas também os têm. Se a leitura falhar, a vitória sai sem eles e cada tela usa os eventos que tem.

**Invariantes em produção.** Antes de gravar, o servidor confere a conservação do dinheiro, as peças e as cartas. Um defeito de regra vira erro no log, não uma partida corrompida.

**Relógios.** O estado guarda o tempo restante e desde quando corre. O servidor agenda o próximo prazo e o pausa conforme a presença. São três: a partida, a decisão em curso (`turnTimer`, só no modo com tempo) e o leilão. Se a gravação falhar, seja a de um prazo ou a de alguém que saiu ou voltou, o servidor tenta de novo a cada 1,5 segundo até conseguir, sem depender de uma jogada. Após um reinício, o tempo fora do ar não é descontado.

**Computador que dorme.** Os prazos guardam instantes, então 45 minutos de sono venceriam todos de uma vez. `ClockWatch` olha a hora a cada segundo, e também antes de cada tarefa de sala e de cada prazo, porque ao acordar uma queda de conexão pode chegar primeiro. Se entre duas olhadas passarem mais de 5 segundos, ou se a hora voltar mais que isso, `RoomService.skipGap` para os relógios na última hora conferida e os retoma na de agora. A espera por quem caiu ou não age anda junto. Vale também para um processo congelado e para a hora do sistema acertada à mão. Os limites de pedidos, a espera por senha errada e a pausa dos bots não guardam instantes da hora do sistema: usam `steadyNow`, que nenhum acerto move.

**Quem é esperado.** `GameService` anota em `room.waiting` quem precisa agir e desde quando, e soma a espera em `member.waitedMs` até a pessoa agir. Fica na memória, como a presença: não é regra do jogo, e um reinício só recomeça a conta.

**Limpeza.** A cada dez minutos saem as salas paradas há mais de `ROOM_RETENTION_DAYS` e, bem antes, os lobbies em que nenhuma partida começou, depois de 24 horas. Uma sala com gente dentro nunca é apagada, e uma vazia que ainda esteja na memória sai dela junto (`RoomStore.expireRooms`). O que sai do banco some também do disco: o `secure_delete` sobrescreve as páginas, e `eraseTraces` esvazia o `-wal`, que ainda teria a versão anterior delas. Um backup tirado antes disso já sai sem os dados apagados. Uma migração que recrie uma tabela não passa por isso: rode `VACUUM` depois dela.

**Desligamento.** A ordem em `Gateway.close` importa: responder o que está na fila, enviar o que falta, fechar as conexões, gravar as ausências e só então descartar as salas. Quem não responde ao pedido de fechar, como um celular de tela bloqueada, tem 1 segundo e depois é cortado. O `close()` do Socket.IO sozinho jogaria fora as últimas respostas. O descarte entra na fila de cada sala como última tarefa, para nenhum prazo voltar a ser agendado.

**Logs.** Tudo passa por `services/log.ts`, que apaga qualquer sequência com cara de token ou hash e troca os apelidos da sala (`room.logContext`) por `[jogador N]`. Um erro que ninguém tratou também: `index.ts` o registra no mesmo formato e só então deixa o programa cair. Não basta o nosso código não os registrar: o Prisma copia os dados gravados para dentro de algumas mensagens de erro. A sala aparece por `room.id`, nunca pelo código, que é o convite.

### Mudar o formato da partida

Partidas em andamento atravessam atualizações do servidor. Todo estado lido do banco passa por `hydrateGameState`, que falha em vez de adivinhar.

**Toda mudança de formato sobe `GAME_STATE_VERSION`**, em `domain.ts`, e ganha um passo em `MIGRATIONS[versão anterior]`. Mesmo um campo novo e opcional: sem isso, um servidor mais antigo abriria a partida, guardaria o campo sem o atualizar e a devolveria incoerente. Aconteceu com o prazo da decisão.

| Mudança em `GameState` | Além de subir a versão |
| --- | --- |
| Campo novo com valor neutro (contador, lista, nulo) | Incluir no esquema de `database/gameState.ts` com `.default()`. O passo da migração devolve o estado como veio |
| Parâmetro novo de economia (inclusive dentro de `auction`), ou título novo no tabuleiro | Incluir o parâmetro no esquema. Entram com o valor da Clássica, ou livres |
| Campo renomeado, unidade trocada, carta nova, valor que depende de outros | Converter no passo da migração |

O compilador acusa campo obrigatório esquecido no esquema, e um teste grava e relê centenas de estados para acusar o resto. Outro compara o esquema com `apps/server/test/fixtures/formato-vN.json` e falha se ele mudar sem a versão subir. Ao subir, o arquivo da versão nova se cria sozinho na primeira vez que os testes rodarem. Não atualize o de uma versão já publicada, nem com `vitest -u`: ele é a prova.

Mudança que o esquema não mostra (uma unidade trocada, uma carta nova) nenhum teste acusa: lembre-se da versão.

Gere também uma partida da versão que está saindo em `apps/server/test/fixtures/`. As que estão lá foram gravadas pelo código antigo e não devem ser refeitas.

**O que não abre:** formato mais novo que o servidor (alguém voltou a versão), JSON incompleto ou dinheiro que não fecha. A sala responde `GAME_UNREADABLE`, o log diz o motivo e nada é apagado nem corrigido. As outras salas seguem.

### Mudar um evento

**Os eventos gravados são um contrato público interno.** Quem os lê é uma versão do jogo que ainda não existia quando eles foram escritos: o histórico, os destaques da vitória, o `db:stats`. O esquema de cada tipo está em `packages/shared/src/events.ts`, e cada evento é gravado com a versão dele, em `v`. Os de antes do campo existir são a versão 1.

1. **Evento novo:** tipo em `GameEventBody` e esquema em `EVENT_SCHEMAS`. O compilador cobra o segundo. Suba a versão também, com uma migração que devolve tudo igual: é assim que o `db:check` de um servidor anterior sabe que há eventos que ele não conhece.
2. **Forma que muda** (campo novo obrigatório, nome, unidade): suba `EVENT_VERSION` e escreva `EVENT_MIGRATIONS[versão anterior]`, que recebe todos os tipos e devolve intactos os que não mudaram. Um teste compara com `fixtures/eventos-formato-vN.json` e falha se a forma mudar sem a versão subir.
3. Guarde alguns eventos da versão que sai em `fixtures/eventos-vN.json`. Os que estão lá foram gravados pelo código antigo e não devem ser refeitos.

`GAME_STATE_VERSION` não sobe por isso: o estado e os eventos são gravados separados, e um não depende do outro.

**Evento que não dá para ler**, desconhecido, estragado ou de um servidor mais novo: fica no banco, sai do histórico e dos destaques e vai para o log como `eventos ignorados`. A partida segue, porque o estado não é refeito a partir deles. O `db:check` o acusa antes de uma atualização.

## Interface

| Pasta | Conteúdo |
| --- | --- |
| `services/client.ts` | Socket, sessão e envio de ações |
| `services/store.ts` | Estado da página |
| `services/presenter.ts` | Fila que encena os eventos e alcança o estado oficial |
| `services/audio.ts`, `sound.ts`, `music.ts`, `playlist.ts` | A saída de áudio, os efeitos, a música e a conta que faz todos ouvirem a mesma (decisões 99, 150, 153 e 154) |
| `services/preferences.ts`, `vibration.ts`, `keepAwake.ts`, `notices.ts` | O que vale só neste aparelho: som, padrões realçados, vibração, tela acesa e avisos |
| `services/storage.ts` | O armazenamento do navegador, que pode estar bloqueado ou cheio. Ninguém usa `localStorage` direto |
| `worker/` | O service worker e a parte do build que gera a lista de arquivos e o manifesto |
| `features/` | Tabuleiro, palco, títulos, negociação, histórico... |
| `pages/` | Início, entrada, lobby e mesa |

**Cena e estado.** Uma jogada chega como estado novo mais eventos. O `presenter` anima um evento por vez (dados, passos do peão, carta, valores) e só então adota o estado. Com a aba em segundo plano ou várias jogadas acumuladas, ele pula direto para o fim.

**Partida sem servidor.** O replay e "Aprender jogando" usam a mesma mesa com `store.local` preenchido. As ações vão para o mecanismo que já está na página, e não para o socket. A sala em que a pessoa estava continua guardada e volta ao fechar.

**Abrir sem rede.** O service worker guarda a página e os arquivos do build. Se o servidor não responde em 4 segundos, ele entrega a guardada, que mostra "Sem conexão com o servidor" e tenta voltar. Nada do jogo é guardado. Em `npm run dev` ele não é registrado. Cada build muda o nome do depósito, e o anterior é apagado quando o novo assume.

**Um acontecimento que não dá para encenar** (de um servidor mais novo que a página, ou por um defeito) não para a fila: a página avisa o servidor, desiste da animação e mostra o estado oficial.

**Tela acesa.** No celular, `keepAwake.ts` pede ao sistema para não apagar a tela enquanto a partida corre, porque com ela apagada a conexão é cortada. Solta no fim, na eliminação, com a página fora da frente e depois de dez minutos sem nada acontecer. Só existe em `https` e em `localhost`: pela rede local, em `http`, o navegador não oferece.

**Hora do servidor.** Os prazos vêm como instantes do servidor, e o aparelho pode estar com a hora errada. `services/serverClock.ts` cruza o que cada mensagem prova: um aviso saiu antes de chegar, e uma resposta saiu depois da pergunta (`clock:read`, quatro vezes ao conectar e a cada minuto). O resultado erra no máximo metade da ida e volta mais rápida, e uma mensagem atrasada não o move.

**Leilão tem pressa.** Se um leilão já corre no servidor, o `presenter` abandona a animação em curso: ninguém perde tempo de lance lendo a carta de outra pessoa.

**Camada do topo.** Um `<dialog>` aberto cobre qualquer `z-index`. Avisos, situação da conexão e tela de vitória usam a camada do topo do navegador (`useTopLayer` ou `showModal`), para nunca ficarem atrás de uma janela.

**Leitor de tela e foco.** O `presenter` fala os acontecimentos principais (vez, carta, aluguel, leilão, dívida, falência) por `LiveRegion`. Cada janela tem a sua região: com uma aberta, o navegador silencia todo o resto da página. `useModalDialog` devolve o foco a quem abriu a janela ou, se esse botão não existe mais, ao painel da decisão (`data-decisao`).

**Sem regra em componente.** Componentes perguntam ao mecanismo (`getTurnActions`, `getPropertyActions`, `checkTradeTerms`) e mostram o motivo que ele devolve.

**Medidas do tabuleiro** são proporcionais à largura dele (`cqw`). `geometry.ts` repete as medidas da grade de `board.css` para pôr os peões no lugar, e um teste lê o CSS e compara. Assim o mesmo componente serve ao desktop, ao celular, à versão ampliada e à vitrine da página inicial.

### Duas mesas

A partir de 1100 px de largura (68,75 rem: mais, para quem usa letra grande no navegador) vale a mesa de computador (`pages/TablePage.tsx`). Abaixo disso vale `features/table/MobileTable.tsx`, que ocupa a tela exata e nunca rola: saldos, tabuleiro, decisão e barra de navegação estão sempre à vista. Os painéis e o menu (`features/table/TableMenu.tsx`) são os mesmos nas duas.

| Peça | Papel |
| --- | --- |
| `BoardViewport` | Tabuleiro inteiro ou ampliado, com arrasto e pinça |
| `RouteStrip` | No tabuleiro pequeno, as casas ao redor do peão em tamanho legível |
| `ManageSheet` | Construir, vender, hipotecar e resgatar, uma aba por tarefa |
| `ReplayControls`, `LessonGuide` | O que muda na mesa quando ela é um replay ou a lição |
| `WorthChart` | O patrimônio de cada pessoa ao longo da partida, na repetição e no fim. O `Tape` pesa cada jogada ao refazê-la |
| `ConfirmTap` | Segundo clique ou toque para o que custa caro desfazer |
| `CrashScreen` | Troca a página em branco de um erro de tela por uma explicação e um botão de recarregar, e avisa o servidor. `services/crashReport.ts` avisa também dos erros que não apagam a tela |
| `DeadlineNotice` | Últimos 30 segundos da decisão, ou último minuto antes de a mesa poder seguir sem a pessoa |
| `useBackGuard` | O "voltar" do Android fecha a janela e depois pergunta, em vez de sair da partida |

**O tabuleiro decide sozinho quando resumir.** Abaixo de 35rem de largura *dele* (não da tela), uma consulta de contêiner troca nomes por siglas. Por isso o ampliado mostra os nomes no mesmo celular.

**Variantes de tela** ficam em `styles/index.css`: `deitado`, `baixa`, `teclado`, `amplo` e `toque`. O teclado do Android encolhe a página (`interactive-widget=resizes-content`), e `teclado` dá o espaço que sobra para a decisão.

**Teclado do iPhone.** O Safari não encolhe a página: o teclado a cobre. `services/keyboard.ts` compara a altura da página com a do `visualViewport` e, quando há um teclado por cima, põe a classe `teclado-por-cima` e as medidas `--altura-visivel` e `--topo-visivel`. A mesa e as janelas passam a caber nelas, e `teclado` vale também nesse caso. Onde a página já encolheu a diferença é zero, então o Android não passa por aqui. A classe só sai quando o teclado sai: se saísse com o foco, o botão fugiria de baixo do dedo no instante do toque.

**Painel que troca sob o dedo.** Quando a fase muda, um véu invisível ignora toques por 350 ms: o segundo toque em "Lançar dados" não pode virar "Comprar". Na escritura a fase não muda, mas os botões mudam: ali a proteção são as colunas fixas e a confirmação.

## Migrar para PostgreSQL

1. `prisma/schema.prisma`: `provider = "postgresql"`.
2. `apps/server/src/database/client.ts`: trocar o adaptador por `@prisma/adapter-pg`.
3. `prisma.config.ts` e `apps/server/src/config.ts`: aceitar uma URL em vez de um arquivo.
4. Recriar as migrações.

O esquema não usa nada específico do SQLite. A cada envio, o GitHub confere isso: gera o mesmo esquema para PostgreSQL e roda nele os testes de disputa, recuperação, migração e gravação (`npm run test:postgres`, em [TESTING.md](TESTING.md#postgresql)). O adaptador usado ali, em `apps/server/test/postgres/client.ts`, serve de ponto de partida para o passo 2.

## Mais de uma instância

Hoje é uma instância só, porque fila, salas e relógios vivem na memória do processo. Para crescer:

1. **Afinidade por sala:** encaminhar todas as conexões de um código para a mesma instância. Resolve a maior parte sem mudar o código.
2. **Ou estado compartilhado:** adaptador Redis do Socket.IO para as transmissões, trava distribuída no lugar da fila e um agendador único para os prazos.

A gravação condicionada à versão já protege o dinheiro e os títulos se duas instâncias disputarem a mesma partida: a atrasada é recusada, relê o banco e se atualiza (`recovery.test.ts`). Isso evita corrupção, mas não é suporte a várias instâncias: os avisos de uma não chegam a quem está na outra, e os dados do lobby não têm essa proteção.
