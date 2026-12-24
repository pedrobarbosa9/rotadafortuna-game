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
| `testing/` | Bots, dados roteirizados e cenários |

**Transição.** Cada ação trabalha em uma cópia (`Draft`). Se uma regra recusa, a cópia é descartada e o estado original continua intacto. Isso torna toda ação atômica.

**Verificar e executar.** Cada ação tem um `checkX` que devolve `null` ou a violação. A execução chama o mesmo `checkX` que a interface usa para habilitar botões, então os dois não divergem.

**Máquina de fases.** Só `settle()` decide a próxima fase, sempre na mesma prioridade:

```
dívida pendente → DEBT_RESOLUTION
leilão aberto   → AUCTION
turno encerrado → próximo jogador
título livre    → WAITING_FOR_PURCHASE_DECISION
já lançou dados → PROPERTY_MANAGEMENT
detido          → JAIL_DECISION
senão           → WAITING_FOR_ROLL
```

Rolar, mover e resolver a casa são etapas internas de uma mesma transição. O cliente as recebe como eventos para animar, mas a partida nunca fica parada nelas.

## Servidor

```
socket → limite de frequência → Zod → fila da sala → mecanismo → invariantes → banco → todos
```

| Peça | Papel |
| --- | --- |
| `sockets/gateway.ts` | Conexões, identidade e padronização das respostas |
| `rooms/roomService.ts` | Entrar, sair, anfitrião, início, abandono |
| `game/gameService.ts` | Aplica ações, relógios, grava e publica |
| `middleware/clientError.ts` | `POST /api/client-error`: registra no log um erro da página, sem o código da sala |
| `rooms/roomStore.ts` | Salas em memória, carregadas do banco sob demanda |
| `database/roomRepository.ts` | Persistência com Prisma |
| `database/gameState.ts` | Única porta entre o JSON gravado e o jogo: migra, completa e confere |
| `services/clockWatch.ts` | Percebe que o computador dormiu ou teve a hora acertada |

**Limite por endereço.** As conexões são contadas no transporte, antes do jogo: uma que nunca se apresenta também ocupa o servidor. `middleware/address.ts` decide o endereço de quem conecta, para este e para os limites de tentativa.

**Fila por sala.** Cada sala executa uma tarefa por vez. Não há duas ações lendo o mesmo estado. O acesso é sempre por `RoomStore.run(código, tarefa)`: se a sala for descartada enquanto a tarefa espera, ela recomeça com a versão vigente. Entre duas tarefas o laço de eventos dá uma volta, para a resposta da primeira sair antes dos avisos da segunda.

**Gravação.** Estado, eventos e comando executado entram em uma transação só, condicionada à versão anterior. Se ela falha, a memória volta ao que era e ninguém é avisado de nada.

**Modo WAL.** O banco são até três arquivos: `rota.db`, `rota.db-wal` (as últimas jogadas) e `rota.db-shm`. `connectDatabase` liga o modo e exige que cada jogada chegue ao disco antes de seguir. Ao desligar, tudo volta para o primeiro. O backup sai sempre em um arquivo só.

**Gravação incerta.** Um erro não prova que nada foi gravado: a confirmação pode ter se perdido. Por isso, depois de qualquer falha o servidor relê a partida do banco antes da próxima jogada. Se o banco estiver à frente, a memória adota o que está lá e todos recebem.

**Toda escrita em transação.** As salas dividem uma conexão com o SQLite, e o adaptador só isola transações entre si. Um comando avulso cairia na transação aberta por outra sala. Para um comando só, use `$transaction((tx) => ...)`: o Prisma executa uma lista de um item sem abrir transação. O lint recusa as duas formas erradas, e um teste confere que ele continua recusando.

**Destaques da vitória.** São escolhidos uma vez, no fim, entre todos os eventos gravados (`selectHighlights`), e vão na mesma mensagem da vitória. Não ficam no `GameState` porque são derivados: partidas antigas já encerradas também os têm. Se a leitura falhar, a vitória sai sem eles e cada tela usa os eventos que tem.

**Invariantes em produção.** Antes de gravar, o servidor confere a conservação do dinheiro, as peças e as cartas. Um defeito de regra vira erro no log, não uma partida corrompida.

**Relógios.** O estado guarda o tempo restante e desde quando corre. O servidor agenda o próximo prazo e o pausa conforme a presença. São três: a partida, a decisão em curso (`turnTimer`, só no modo com tempo) e o leilão. Se a gravação falhar, seja a de um prazo ou a de alguém que saiu ou voltou, o servidor tenta de novo a cada 1,5 segundo até conseguir, sem depender de uma jogada. Após um reinício, o tempo fora do ar não é descontado.

**Computador que dorme.** Os prazos guardam instantes, então 45 minutos de sono venceriam todos de uma vez. `ClockWatch` olha a hora a cada segundo, e também antes de cada tarefa de sala e de cada prazo, porque ao acordar uma queda de conexão pode chegar primeiro. Se entre duas olhadas passarem mais de 5 segundos, ou se a hora voltar mais que isso, `RoomService.skipGap` para os relógios na última hora conferida e os retoma na de agora. A espera por quem caiu ou não age anda junto. Vale também para um processo congelado e para a hora do sistema acertada à mão.

**Quem é esperado.** `GameService` anota em `room.waiting` quem precisa agir e desde quando, e soma a espera em `member.waitedMs` até a pessoa agir. Fica na memória, como a presença: não é regra do jogo, e um reinício só recomeça a conta.

**Limpeza.** A cada dez minutos saem as salas paradas há mais de `ROOM_RETENTION_DAYS` e, bem antes, os lobbies em que nenhuma partida começou, depois de 24 horas. Uma sala com gente dentro nunca é apagada. O que sai do banco some também do disco: o `secure_delete` sobrescreve as páginas, e `eraseTraces` esvazia o `-wal`, que ainda teria a versão anterior delas. Um backup tirado antes disso já sai sem os dados apagados. Uma migração que recrie uma tabela não passa por isso: rode `VACUUM` depois dela.

**Desligamento.** A ordem em `Gateway.close` importa: responder o que está na fila, enviar o que falta, fechar as conexões, gravar as ausências e só então descartar as salas. Quem não responde ao pedido de fechar, como um celular de tela bloqueada, tem 1 segundo e depois é cortado. O `close()` do Socket.IO sozinho jogaria fora as últimas respostas. O descarte entra na fila de cada sala como última tarefa, para nenhum prazo voltar a ser agendado.

**Logs.** Tudo passa por `services/log.ts`, que apaga qualquer sequência com cara de token ou hash. Um erro que ninguém tratou também: `index.ts` o registra no mesmo formato e só então deixa o programa cair. Não basta o nosso código não os registrar: o Prisma copia os dados gravados para dentro de algumas mensagens de erro. A sala aparece por `room.id`, nunca pelo código, que é o convite.

### Mudar o formato da partida

Partidas em andamento atravessam atualizações do servidor. Todo estado lido do banco passa por `hydrateGameState`, que falha em vez de adivinhar.

**Toda mudança de formato sobe `GAME_STATE_VERSION`**, em `domain.ts`, e ganha um passo em `MIGRATIONS[versão anterior]`. Mesmo um campo novo e opcional: sem isso, um servidor mais antigo abriria a partida, guardaria o campo sem o atualizar e a devolveria incoerente. Aconteceu com o prazo da decisão (defeito 51 em [AUDIT.md](AUDIT.md)).

| Mudança em `GameState` | Além de subir a versão |
| --- | --- |
| Campo novo com valor neutro (contador, lista, nulo) | Incluir no esquema de `database/gameState.ts` com `.default()`. O passo da migração devolve o estado como veio |
| Parâmetro novo de economia (inclusive dentro de `auction`), ou título novo no tabuleiro | Incluir o parâmetro no esquema. Entram com o valor atual do modo, ou livres |
| Campo renomeado, unidade trocada, carta nova, valor que depende de outros | Converter no passo da migração |

O compilador acusa campo obrigatório esquecido no esquema, e um teste grava e relê centenas de estados para acusar o resto. Outro compara o esquema com `apps/server/test/fixtures/formato-vN.json` e falha se ele mudar sem a versão subir. Ao subir, o arquivo da versão nova se cria sozinho na primeira vez que os testes rodarem. Não atualize o de uma versão já publicada, nem com `vitest -u`: ele é a prova.

Mudança que o esquema não mostra (uma unidade trocada, uma carta nova) nenhum teste acusa: lembre-se da versão.

Gere também uma partida da versão que está saindo em `apps/server/test/fixtures/`. As que estão lá foram gravadas pelo código antigo e não devem ser refeitas.

**O que não abre:** formato mais novo que o servidor (alguém voltou a versão), JSON incompleto ou dinheiro que não fecha. A sala responde `GAME_UNREADABLE`, o log diz o motivo e nada é apagado nem corrigido. As outras salas seguem.

## Interface

| Pasta | Conteúdo |
| --- | --- |
| `services/client.ts` | Socket, sessão e envio de ações |
| `services/store.ts` | Estado da página |
| `services/presenter.ts` | Fila que encena os eventos e alcança o estado oficial |
| `features/` | Tabuleiro, palco, títulos, negociação, histórico... |
| `pages/` | Início, entrada, lobby e mesa |

**Cena e estado.** Uma jogada chega como estado novo mais eventos. O `presenter` anima um evento por vez (dados, passos do peão, carta, valores) e só então adota o estado. Com a aba em segundo plano ou várias jogadas acumuladas, ele pula direto para o fim.

**Leilão tem pressa.** Se um leilão já corre no servidor, o `presenter` abandona a animação em curso: ninguém perde tempo de lance lendo a carta de outra pessoa.

**Camada do topo.** Um `<dialog>` aberto cobre qualquer `z-index`. Avisos, situação da conexão e tela de vitória usam a camada do topo do navegador (`useTopLayer` ou `showModal`), para nunca ficarem atrás de uma janela.

**Leitor de tela e foco.** O `presenter` fala os acontecimentos principais (vez, carta, aluguel, leilão, dívida, falência) por `LiveRegion`. Cada janela tem a sua região: com uma aberta, o navegador silencia todo o resto da página. `useModalDialog` devolve o foco a quem abriu a janela ou, se esse botão não existe mais, ao painel da decisão (`data-decisao`).

**Sem regra em componente.** Componentes perguntam ao mecanismo (`getTurnActions`, `getPropertyActions`, `checkTradeTerms`) e mostram o motivo que ele devolve.

**Medidas do tabuleiro** são proporcionais à largura dele (`cqw`). `geometry.ts` repete as medidas da grade de `board.css` para pôr os peões no lugar, e um teste lê o CSS e compara. Assim o mesmo componente serve ao desktop, ao celular, à versão ampliada e à vitrine da página inicial.

### Duas mesas

A partir de 1100 px de largura vale a mesa de computador (`pages/TablePage.tsx`). Abaixo disso vale `features/table/MobileTable.tsx`, que ocupa a tela exata e nunca rola: saldos, tabuleiro, decisão e barra de navegação estão sempre à vista. Os painéis são os mesmos nas duas.

| Peça | Papel |
| --- | --- |
| `BoardViewport` | Tabuleiro inteiro ou ampliado, com arrasto e pinça |
| `RouteStrip` | No tabuleiro pequeno, as casas ao redor do peão em tamanho legível |
| `ManageSheet` | Construir, vender, hipotecar e resgatar, uma aba por tarefa |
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

O esquema não usa nada específico do SQLite.

## Mais de uma instância

Hoje é uma instância só, porque fila, salas e relógios vivem na memória do processo. Para crescer:

1. **Afinidade por sala:** encaminhar todas as conexões de um código para a mesma instância. Resolve a maior parte sem mudar o código.
2. **Ou estado compartilhado:** adaptador Redis do Socket.IO para as transmissões, trava distribuída no lugar da fila e um agendador único para os prazos.

A gravação condicionada à versão já protege o dinheiro e os títulos se duas instâncias disputarem a mesma partida: a atrasada é recusada, relê o banco e se atualiza (`recovery.test.ts`). Isso evita corrupção, mas não é suporte a várias instâncias: os avisos de uma não chegam a quem está na outra, e os dados do lobby não têm essa proteção.
