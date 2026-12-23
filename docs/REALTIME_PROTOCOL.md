# Protocolo em tempo real

Socket.IO, com tipos em `packages/shared/src/protocol.ts` e validação Zod de tudo que chega. Cada sala é um canal próprio.

## Princípios

1. **O cliente envia intenções.** Nenhuma ação carrega preço, saldo ou resultado de dado. Campos extras são recusados.
2. **A identidade é da conexão.** Ao criar, entrar ou retomar, o servidor amarra jogador e sala ao socket. Comandos não informam quem age, então não há como agir por outra pessoa.
3. **Gravar antes de publicar.** Ninguém vê uma jogada que o banco não confirmou.
4. **O estado oficial sempre vai inteiro.** Cada atualização traz o estado público completo e os eventos que levaram a ele. Eventos servem para animar e narrar, nunca para reconstruir o estado.

## Cliente para servidor

Toda mensagem recebe resposta `{ ok: true, data }` ou `{ ok: false, error: { code, message } }`, com a mensagem pronta para exibir.

| Evento | Uso |
| --- | --- |
| `room:create` `{ name }` | Cria a sala e devolve a sessão com o token |
| `room:peek` `{ code }` | Prévia pública antes de entrar |
| `room:join` `{ code, name }` | Entra no lobby e devolve a sessão com o token |
| `room:resume` `{ code, token }` | Recupera a participação |
| `room:leave` | Sai; durante a partida é abandono |
| `room:settings` | Anfitrião muda as regras; todos precisam confirmar de novo |
| `room:rematch` | Anfitrião volta ao lobby depois do fim |
| `player:update` | Apelido, cor, peão e confirmação |
| `player:remove-absent` `{ playerId }` | Segue sem quem caiu ou, com a partida esperando, sem quem está conectado e não age |
| `player:kick` `{ playerId }` | Anfitrião tira alguém do lobby, mesmo conectado |
| `game:start` | Anfitrião inicia |
| `game:action` | Qualquer ação de jogo (abaixo) |
| `game:sync` | Pede a sessão completa |
| `game:history` `{ beforeSeq }` | Página de eventos anteriores |

### `game:action`

```ts
{
  gameId: string,
  requestId: string,      // único por comando
  expectedStep?: number,  // obrigatório nas ações de turno e nos lances de leilão
  action: { type: 'ROLL' } | { type: 'BID', amount } | ...
}
```

Os tipos de ação estão em `packages/shared/src/actions.ts`. A especificação sugeria um evento por ação (`game:roll`, `game:buy`...). Um evento único com união discriminada dá o mesmo resultado com uma só validação, fila e proteção contra repetição.

## Servidor para cliente

| Evento | Conteúdo |
| --- | --- |
| `room:update` | Sala, participantes, conexão e prazo de abandono |
| `game:update` | Estado público, eventos novos, destaques da partida (só no fim), `idleAt` e relógio do servidor |
| `player:presence` | Caiu, voltou ou saiu, durante a partida |
| `session:replaced` | A mesma identidade foi aberta em outro lugar |
| `session:removed` `{ reason }` | Só para quem perdeu o lugar com a página aberta: `KICKED` (tirado do lobby) ou `IDLE` (a mesa seguiu sem a pessoa) |

`idleAt` é o instante a partir do qual a mesa pode seguir sem a pessoa conectada que precisa agir. É nulo quando ninguém é esperado. Um `game:update` sem eventos e com a mesma versão serve só para atualizá-lo: acontece quando essa pessoa volta à sala, ou quando o computador do servidor acorda.

A ordem dos baralhos nunca sai do servidor: o cliente recebe só as contagens.

## Comandos repetidos e atrasados

- **Reenvio** (`requestId`): o comando executado fica registrado na mesma transação do seu efeito. Recebê-lo de novo confirma sem repetir, mesmo depois de reiniciar o servidor.
- **Clique duplo** (`expectedStep`): `state.step` avança a cada ação de turno. Depois de uma dupla a fase continua sendo "lançar dados", mas o passo mudou, e o segundo clique recebe `STALE_STEP`.
- **Lance atrasado** (`expectedStep`): lances não avançam o passo, porque várias pessoas disputam ao mesmo tempo, mas são conferidos contra ele. Um lance reenviado depois de uma queda não vale no leilão seguinte.
- **Corrida entre jogadores**: cada sala processa um comando por vez, em fila.

## Reconexão

1. O token (256 bits) é entregue uma vez, só ao dono, e fica no aparelho. O servidor guarda apenas o SHA-256.
2. Na queda, o jogador aparece como desconectado e as decisões dele ficam em espera.
3. Ao voltar, o cliente envia `room:resume` e recebe o estado atual com os últimos 80 eventos e, se a partida acabou, os destaques.
4. Se a resposta de um comando se perdeu, o cliente o reenvia com o mesmo `requestId`.
5. Se a conexão cair enquanto o servidor ainda gravava a entrada ou a volta, a pessoa é marcada como ausente ao fim da gravação. Ninguém fica "conectado" sem estar.

6. Um servidor sendo desligado não responde ao que chega depois do pedido. O cliente trata como queda: reconecta e reenvia com o mesmo `requestId`.

**De volta ao primeiro plano.** Com o celular bloqueado, a página congela e a conexão pode morrer sem avisar. Ao voltar (`visibilitychange`), ao sair do cache de páginas (`pageshow` com `persisted`) e quando a internet volta (`online`), o cliente envia `game:sync` na hora. Sem resposta em 3 segundos, abre outra conexão e retoma a sessão. O retrato só substitui a cena se for mais novo que ela: trocar de aba não corta animações nem o histórico já carregado.

O cliente aplica o estado de uma resposta no instante em que ela chega. Esperar a promessa permitiria que um aviso mais novo, no mesmo pacote, fosse sobrescrito por ela.

## Transporte

A conexão começa por HTTP comum e passa para WebSocket quando ele responde. Na ordem inversa, redes que bloqueiam WebSocket não conectariam nunca.

## Limites

| Limite | Valor |
| --- | --- |
| Tamanho de mensagem | 16 KB |
| Mensagens por conexão | rajada de 40, depois 12 por segundo, inclusive malformadas ou sem pedido de confirmação |
| Conexões abertas por IP | 60 (`MAX_CONNECTIONS_PER_IP`). Em todos os limites por IP, uma rede IPv6 `/64` conta como um endereço só. O excesso recebe HTTP 403 com a explicação, que a página mostra |
| Criação de salas por IP | rajada de 10, depois 2 por minuto |
| Códigos consultados por IP | rajada de 30, depois 1 a cada 2 segundos |
| Avisos de erro na página (`POST /api/client-error`) | 3 por IP e 30 no servidor inteiro, depois 1 por minuto cada; cada página envia no máximo 3. Mensagem de até 300 caracteres e pilha de até 2.000 |
| Origem | a própria página ou `ALLOWED_ORIGINS` |

## Erros

`INVALID_PAYLOAD`, `RATE_LIMITED`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_STARTED`, `NAME_TAKEN`, `NAME_NOT_ALLOWED` (apelido ofensivo), `CHOICE_TAKEN`, `NOT_IN_ROOM`, `NOT_HOST`, `NOT_ENOUGH_PLAYERS`, `INVALID_TOKEN`, `STALE_STEP`, `RULE` (recusa do mecanismo de regras), `NOT_ALLOWED`, `GAME_UNREADABLE` (a partida gravada não pode ser aberta por este servidor; o cliente guarda o lugar e para de insistir), `INTERNAL`.
