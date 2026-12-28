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
| `room:create` `{ name, password?, settings? }` | Cria a sala e devolve a sessão com o token. Sem `settings`, a mesa é a Clássica |
| `room:peek` `{ code }` | Prévia pública antes de entrar. Em sala com senha, só `{ code, status, hasPassword: true, allowsSpectators }` |
| `room:join` `{ code, name, password? }` | Entra no lobby e devolve a sessão com o token |
| `room:resume` `{ code, token }` | Recupera a participação |
| `room:leave` | Sai; durante a partida é abandono |
| `room:spectate` `{ code, password? }` | Só assistir. Recusado (`NOT_ALLOWED`) se a sala não permitir. Devolve sala e partida, sem token nem identidade |
| `room:settings` `{ maxPlayers, timeLimitMinutes, goalPercent, rules, botDelayMs, botLevel, allowsSpectators }` | Anfitrião muda as regras; todos precisam confirmar de novo, a não ser que só os bots (ritmo e nível) ou a plateia tenham mudado. `rules` vai sempre inteiro, e valor fora de `RULE_LIMITS` é `INVALID_PAYLOAD`. O nome do preset não viaja: cada lado o calcula pelos valores |
| `room:password` `{ password }` | Anfitrião põe, troca ou, com `null`, tira a senha, só no lobby. Quem já entrou continua, e ninguém precisa confirmar de novo |
| `clock:read` | Que horas são no servidor. A página mede a ida e volta e acerta os relógios da tela |
| `room:bot-pace` `{ botDelayMs }` | Anfitrião muda o ritmo dos bots, no lobby ou no meio da partida |
| `room:bot-level` `{ botLevel }` | Anfitrião escolhe o nível dos bots: `SHARP` ou `CALM`. Durante a partida, `NOT_ALLOWED` se houver mais de uma pessoa na mesa |
| `room:rematch` | Anfitrião volta ao lobby depois do fim |
| `player:update` | Apelido, cor, peão e confirmação |
| `player:remove-absent` `{ playerId }` | Segue sem quem caiu ou, com a partida esperando, sem quem está conectado e não age |
| `room:add-bot` | Anfitrião põe um bot em um lugar livre do lobby. Ele sai por `player:kick`, como qualquer pessoa |
| `player:bot-takeover` `{ playerId }` | Um bot joga por quem caiu, até a volta. Vale o mesmo prazo de seguir sem a pessoa |
| `player:kick` `{ playerId }` | Anfitrião tira alguém do lobby, mesmo conectado |
| `game:start` | Anfitrião inicia |
| `game:action` | Qualquer ação de jogo (abaixo) |
| `game:end-bots` | Quem já saiu da partida pede o fim, quando só restam bots em jogo. Um bot propõe e os outros concordam |
| `game:sync` | Pede a sessão completa |
| `game:history` `{ beforeSeq }` | Página de eventos anteriores. Vale também para quem assiste |
| `game:replay` | O replay da partida, só depois do fim |
| `room:react` `{ reaction }` | Uma reação da lista em `packages/shared/src/reactions.ts` |
| `player:looking` `{ isLooking }` | Se a página está à vista e em foco. Só decide se um aviso fora da tela é preciso |
| `push:key` | A chave pública dos avisos, ou `null` se este servidor não os envia |
| `push:subscribe` `{ endpoint, p256dh, auth }`, `push:unsubscribe` `{ endpoint }` | Liga e desliga os avisos neste navegador. Até 3 por pessoa em cada sala |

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
| `room:update` | Sala, participantes, conexão, prazo de abandono, quantos assistem (`spectators`) e quem é bot (`isBot`) ou está sendo jogado por um (`playedByBot`) e quantas partidas cada um venceu na sala (`wins`) |
| `game:update` | Estado público, eventos novos, destaques da partida (só no fim), `idleAt` e relógio do servidor |
| `player:presence` | Caiu, voltou ou saiu, durante a partida. A interface só escreve um aviso se a queda passar de 10 segundos |
| `player:reaction` `{ playerId, reaction }` | Alguém reagiu. Não é gravada, e quem chega depois não a recebe |
| `session:replaced` | A mesma identidade foi aberta em outro lugar. A página que o recebe se desconecta e não tenta voltar sozinha: na próxima queda ela tomaria o lugar de quem está jogando |
| `session:removed` `{ reason }` | Só para quem perdeu o lugar com a página aberta: `KICKED` (tirado do lobby) ou `IDLE` (a mesa seguiu sem a pessoa). Para quem assiste: `SPECTATORS_OFF` (o anfitrião fechou a sala à plateia) ou `CLOSED` (a sala acabou) |

`idleAt` é o instante a partir do qual a mesa pode seguir sem a pessoa conectada que precisa agir. É nulo quando ninguém é esperado. Um `game:update` sem eventos e com a mesma versão serve só para atualizá-lo: acontece quando essa pessoa volta à sala, ou quando o computador do servidor acorda.

**Bots** não têm conexão nem token entregue a alguém. O servidor joga por eles na fila da sala, com `applyAction` e um `requestId` próprio, e decide a partir de `toPublicState`: o que um bot sabe é o que qualquer navegador recebe.

A ordem dos baralhos nunca sai do servidor: o cliente recebe só as contagens.

O formato exato de cada aviso está em `apps/server/test/serverEvents.ts`, e os testes conferem com ele tudo o que qualquer cliente recebe. Um evento novo sem esquema não compila.

## Comandos repetidos e atrasados

- **Reenvio** (`requestId`): o comando executado fica registrado na mesma transação do seu efeito. Recebê-lo de novo confirma sem repetir, mesmo depois de reiniciar o servidor.
- **Clique duplo** (`expectedStep`): `state.step` avança a cada ação de turno. Depois de uma dupla a fase continua sendo "lançar dados", mas o passo mudou, e o segundo clique recebe `STALE_STEP`.
- **Lance atrasado** (`expectedStep`): lances não avançam o passo, porque várias pessoas disputam ao mesmo tempo, mas são conferidos contra ele. Um lance reenviado depois de uma queda não vale no leilão seguinte.
- **Corrida entre jogadores**: cada sala processa um comando por vez, em fila.

## Sala com senha

A senha se soma ao código, não o substitui. Tem de 4 a 64 caracteres, sem espaço nas pontas nem caractere de controle. O servidor compara a forma NFC, para o mesmo acento digitado em aparelhos diferentes valer igual.

- `RoomView` e `RoomPreview` trazem só `hasPassword`. Nem a senha nem o hash voltam para alguém, nem para quem a escolheu.
- `room:join` sem `password` recebe `PASSWORD_REQUIRED`, e com a errada `WRONG_PASSWORD`. A senha é conferida antes da lotação e do apelido: quem não a tem não descobre quem está na mesa nem se há vaga.
- `room:resume` não pede senha: o token já prova que a pessoa entrou.
- Que o código existe continua visível, como nas salas sem senha. É o que permite dizer "senha incorreta" em vez de "sala não encontrada". O limite de códigos consultados é o que protege essa parte.

## Quem só assiste

A conexão entra no canal da sala sem ocupar lugar. Recebe os mesmos `room:update`, `game:update` e `player:reaction`, e todo comando de jogador responde `NOT_IN_ROOM`. Só há contagem: o servidor não pergunta nem guarda quem é.

- São no máximo 10 por sala. A senha, se houver, é exigida como em `room:join`, com os mesmos limites.
- Uma conexão ocupa um lugar só, o último que pediu. Dois pedidos juntos (criar, entrar, assistir) não deixam um lugar fantasma: o anterior fica como em uma queda.
- Uma conexão tem um papel só. Se a de quem joga passar a assistir a outra sala, o lugar dela fica como em uma queda: guardado, até ela voltar.
- Depois de uma queda, a página pede `room:spectate` de novo. Não há sessão a retomar.

## Replay

Um arquivo JSON com `format: "rota-da-fortuna/replay"` e `version`. Traz o começo (regras, participantes, hora e sorteios) e um passo por ação: quem, o quê, quando e os números sorteados. `playReplay`, no mecanismo, refaz a partida, e a página faz isso sem o servidor. O esquema está em `packages/shared/src/replay.ts`.

Um arquivo vem de qualquer lugar: ele passa por `replaySchema` e cada ação é executada pelas regras. Uma que elas recusem encerra o replay com uma explicação.

## Avisos fora da tela

Existem com as variáveis `VAPID_*` preenchidas. A mensagem é `{ "kind": "TURN" }`, cifrada para o navegador, e nada mais.

| `kind` | Quando |
| --- | --- |
| `TURN` | A mesa passou a esperar por você, inclusive por uma dívida fora da vez |
| `TRADE` | Você recebeu uma proposta |
| `AUCTION` | Um leilão de que você pode participar começou |
| `SOON` | Faltam 30 segundos para o jogo concluir o seu turno, no modo com tempo |
| `OVER` | A partida terminou |

Vão só para quem está desconectado ou avisou que não está olhando, e o service worker confere de novo antes de mostrar. São até 6 seguidos por pessoa, depois um a cada 10 segundos. A inscrição some quando a pessoa sai da sala, desliga os avisos, quando a sala é apagada ou quando o serviço de push responde que o endereço não existe mais. Uma falha de envio vai para o log e não chega ao jogo.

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

As mensagens acima de 1 KB viajam comprimidas (`permessage-deflate`), sem contexto guardado entre elas. Um navegador que não aceite recebe sem compressão.

O código da sala não passa por HTTP: a página o lê do endereço, depois do `#`, e só o envia pelo socket. O link de quem assiste, `/#/assistir/CODIGO`, também.

## Limites

| Limite | Valor |
| --- | --- |
| Tamanho de mensagem | 16 KB. A maior intenção de verdade, uma troca com muitos títulos, não chega a 2 KB |
| Mensagens à espera de uma conexão lenta | 64, cerca de 500 KB. Passou disto, ela é fechada e a página volta sozinha |
| Mensagens do jogo por conexão | rajada de 40, depois 12 por segundo, inclusive malformadas ou sem pedido de confirmação. Quem insiste é desconectado |
| Tudo o que chega por uma conexão | rajada de 150, depois 40 por segundo, contando eventos que não existem e avisos do próprio protocolo. Passou disto, ela é cortada |
| Conexões abertas por IP | 60 (`MAX_CONNECTIONS_PER_IP`). Em todos os limites por IP, uma rede IPv6 `/64` conta como um endereço só. O excesso recebe HTTP 403 com a explicação, que a página mostra |
| Criação de salas por IP | rajada de 10, depois 2 por minuto |
| Códigos consultados por IP | rajada de 30, depois 1 a cada 2 segundos |
| Senhas testadas por IP | rajada de 10, depois 10 por minuto. A partir do quarto erro seguido na mesma sala, uma espera de 2 segundos que dobra a cada erro, até 5 minutos. Uma hora sem errar, ou acertar, zera a conta daquela sala |
| Senhas testadas por sala | rajada de 30, depois 2 por minuto, somando todos os endereços |
| Senhas novas por IP | rajada de 5, depois 4 por minuto. Tirar a senha não conta |
| Reações | 1 a cada 2 segundos por pessoa e 20 por minuto na sala |
| Propostas de troca e placas "Vende-se" | rajada de 10 por pessoa, somadas, depois 1 a cada 4 segundos |
| Pessoas assistindo | 10 por sala |
| Replay e inscrição de avisos por IP | o mesmo limite dos códigos consultados |
| Avisos de erro na página (`POST /api/client-error`) | 3 por IP e 30 no servidor inteiro, depois 1 por minuto cada; cada página envia no máximo 3. Pedido de até 4 KB, com mensagem de até 300 caracteres e pilha de até 2.000 |
| Origem | a própria página ou `ALLOWED_ORIGINS` |

## Erros

`INVALID_PAYLOAD`, `RATE_LIMITED`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_STARTED`, `PASSWORD_REQUIRED`, `WRONG_PASSWORD`, `NAME_TAKEN`, `NAME_NOT_ALLOWED` (apelido ofensivo), `CHOICE_TAKEN`, `NOT_IN_ROOM`, `NOT_HOST`, `NOT_ENOUGH_PLAYERS`, `INVALID_TOKEN`, `STALE_STEP`, `RULE` (recusa do mecanismo de regras), `NOT_ALLOWED`, `GAME_UNREADABLE` (a partida gravada não pode ser aberta por este servidor; o cliente guarda o lugar e para de insistir), `INTERNAL`.
