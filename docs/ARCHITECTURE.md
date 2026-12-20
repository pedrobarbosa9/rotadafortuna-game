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
| `rooms/roomStore.ts` | Salas em memória, carregadas do banco sob demanda |
| `database/roomRepository.ts` | Persistência com Prisma |

**Fila por sala.** Cada sala executa uma tarefa por vez. Não há duas ações lendo o mesmo estado. O acesso é sempre por `RoomStore.run(código, tarefa)`: se a sala for descartada enquanto a tarefa espera, ela recomeça com a versão vigente. Entre duas tarefas o laço de eventos dá uma volta, para a resposta da primeira sair antes dos avisos da segunda.

**Gravação.** Estado, eventos e comando executado entram em uma transação só, condicionada à versão anterior. Se ela falha, a memória volta ao que era e ninguém é avisado de nada.

**Gravação incerta.** Um erro não prova que nada foi gravado: a confirmação pode ter se perdido. Por isso, depois de qualquer falha o servidor relê a partida do banco antes da próxima jogada. Se o banco estiver à frente, a memória adota o que está lá e todos recebem.

**Toda escrita em transação.** As salas dividem uma conexão com o SQLite, e o adaptador só isola transações entre si. Um comando avulso cairia na transação aberta por outra sala. Para um comando só, use `$transaction((tx) => ...)`: o Prisma executa uma lista de um item sem abrir transação.

**Invariantes em produção.** Antes de gravar, o servidor confere a conservação do dinheiro, as peças e as cartas. Um defeito de regra vira erro no log, não uma partida corrompida.

**Relógios.** O estado guarda o tempo restante e desde quando corre. O servidor agenda o próximo prazo e o pausa conforme a presença. Se a gravação de um prazo falhar, ele tenta de novo até conseguir. Após um reinício, o tempo fora do ar não é descontado.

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

**Sem regra em componente.** Componentes perguntam ao mecanismo (`getTurnActions`, `getPropertyActions`, `checkTradeTerms`) e mostram o motivo que ele devolve.

**Medidas do tabuleiro** são proporcionais à largura dele (`cqw`), então o mesmo componente serve ao desktop, ao celular, à versão ampliada e à vitrine da página inicial.

### Duas mesas

A partir de 1100 px de largura vale a mesa de computador (`pages/TablePage.tsx`). Abaixo disso vale `features/table/MobileTable.tsx`, que ocupa a tela exata e nunca rola: saldos, tabuleiro, decisão e barra de navegação estão sempre à vista. Os painéis são os mesmos nas duas.

| Peça | Papel |
| --- | --- |
| `BoardViewport` | Tabuleiro inteiro ou ampliado, com arrasto e pinça |
| `RouteStrip` | No tabuleiro pequeno, as casas ao redor do peão em tamanho legível |
| `ManageSheet` | Construir, vender, hipotecar e resgatar, uma aba por tarefa |
| `ConfirmTap` | Segundo toque para o que custa caro desfazer, só em tela de toque |
| `useBackGuard` | O "voltar" do Android fecha a janela e depois pergunta, em vez de sair da partida |

**O tabuleiro decide sozinho quando resumir.** Abaixo de 35rem de largura *dele* (não da tela), uma consulta de contêiner troca nomes por siglas. Por isso o ampliado mostra os nomes no mesmo celular.

**Variantes de tela** ficam em `styles/index.css`: `deitado`, `baixa`, `teclado`, `amplo` e `toque`. O teclado do Android encolhe a página (`interactive-widget=resizes-content`), e `teclado` dá o espaço que sobra para a decisão.

**Painel que troca sob o dedo.** Quando a fase muda, um véu invisível ignora toques por 350 ms: o segundo toque em "Lançar dados" não pode virar "Comprar".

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
