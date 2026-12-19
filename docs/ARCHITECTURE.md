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

**Fila por sala.** Cada sala executa uma tarefa por vez. Não há duas ações lendo o mesmo estado.

**Gravação.** Estado, eventos e comando executado entram em uma transação só, condicionada à versão anterior. Se ela falha, a memória não muda e ninguém é avisado de nada.

**Invariantes em produção.** Antes de gravar, o servidor confere a conservação do dinheiro, as peças e as cartas. Um defeito de regra vira erro no log, não uma partida corrompida.

**Relógios.** O estado guarda o tempo restante e desde quando corre. O servidor agenda o próximo prazo e o pausa conforme a presença. Após um reinício, o tempo fora do ar não é descontado.

## Interface

| Pasta | Conteúdo |
| --- | --- |
| `services/client.ts` | Socket, sessão e envio de ações |
| `services/store.ts` | Estado da página |
| `services/presenter.ts` | Fila que encena os eventos e alcança o estado oficial |
| `features/` | Tabuleiro, palco, títulos, negociação, histórico... |
| `pages/` | Início, entrada, lobby e mesa |

**Cena e estado.** Uma jogada chega como estado novo mais eventos. O `presenter` anima um evento por vez (dados, passos do peão, carta, valores) e só então adota o estado. Com a aba em segundo plano ou várias jogadas acumuladas, ele pula direto para o fim.

**Sem regra em componente.** Componentes perguntam ao mecanismo (`getTurnActions`, `getPropertyActions`, `checkTradeTerms`) e mostram o motivo que ele devolve.

**Medidas do tabuleiro** são proporcionais à largura dele (`cqw`), então o mesmo componente serve ao desktop, ao celular, à versão ampliada e à vitrine da página inicial.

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

A gravação condicionada à versão já protege os dados se duas instâncias disputarem a mesma sala: uma delas falha em vez de sobrescrever.
