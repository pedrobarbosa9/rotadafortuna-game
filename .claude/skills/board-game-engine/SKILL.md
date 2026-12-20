---
name: board-game-engine
description: Orienta mudanças nas mecânicas do jogo Rota da Fortuna (regras, turnos, economia, cartas, detenção, construções, hipotecas, leilão, negociação, falência) em packages/game-engine. Use ao criar ou alterar uma ação, regra, carta, valor ou fase, ao investigar saldo, turno ou estado inconsistente e ao verificar a sincronização entre jogadores.
---

# Mecanismo do jogo

## Antes de mudar

1. Leia a seção da regra em `docs/RULEBOOK.md`. Ela vale mais que a memória de outros jogos do gênero.
2. Valores: `docs/ECONOMY.md`. Arquitetura e fases: `docs/ARCHITECTURE.md`.
3. Se a regra é ambígua, escolha a opção mais simples de explicar a um jogador e registre no RULEBOOK como **Decisão**.

## Criar uma ação

1. Schema em `packages/shared/src/actions.ts`. Só intenção: nada de preço, saldo ou resultado. Se ela faz o turno andar, inclua em `STEP_BOUND_ACTIONS`; se um reenvio atrasado puder valer em outro momento, em `STEP_CHECKED_ACTIONS`.
2. Em `rules/<assunto>.ts`, um `checkX(state, playerId, ...)` que devolve `null` ou `RuleError`, e a execução, que começa com `assertAllowed(checkX(...))`.
3. `case` em `applyAction.ts`.
4. Evento novo, se houver, em `GameEventBody` (`packages/shared/src/domain.ts`).
5. `availableActions.ts`, para a interface saber quando oferecer e por que não.
6. Interface: painel em `features/stage`, frase em `features/history/describeEvent.ts` e, se precisar, animação em `services/presenter.ts`.
7. Testes do caso permitido e de cada recusa.

O TypeScript aponta os `switch` incompletos: rode `npm run typecheck` e siga os erros.

## Criar ou mudar uma carta

Edite `data/cards.ts`. Carta é dado: use um `CardEffect` existente. Um efeito novo é um tipo novo em `domain.ts` e um `case` em `applyCardEffect`, nunca uma função na carta. O conjunto precisa continuar com 16 cartas, e o texto precisa citar o valor do efeito (há teste para isso).

## Preservar os invariantes

`invariants.ts` lista o que nunca pode quebrar: dinheiro total, peças, cartas, donos ativos, construção uniforme e fase coerente. O servidor se recusa a gravar um estado que os viole.

- Dinheiro só por `draft.transfer`.
- Cobrança obrigatória só por `pushDebt`. Ela já trata falta de saldo, falência e ordem.
- Peças só por `setLevel`, em `building.ts`.
- Nunca capture erro dentro de uma regra para continuar: lançar descarta o rascunho e é isso que garante a atomicidade.
- Criou uma verdade nova? Acrescente em `findInvariantViolations`.

## Evitar inconsistência de turno

- Não escreva `state.phase`. Ajuste `pendingPurchase`, `debts`, `auction`, `hasRolled`, `extraRoll` ou `turnEnding` e deixe `settle()` decidir.
- Quem deve agir nem sempre é o jogador da vez: use `actingPlayerId`. Uma carta pode endividar outra pessoa.
- Uma ação pode eliminar alguém. Confira o que acontece se for o jogador da vez, o credor ou um participante do leilão.
- Teste a ação depois de uma dupla: a jogada extra precisa sobreviver a compra, leilão e dívida.

## Testar

```
npx vitest run packages/game-engine          regras e partidas simuladas
npx vitest run apps/server                   sincronização, reconexão e persistência
npm run simulate -- 150                      equilíbrio, quando mudar valores
```

`TestGame` (`src/testing/testGame.ts`) monta cenários e confere os invariantes a cada ação:

```ts
const game = new TestGame({ players: 3 }).giveGroup('b', 'salvador', 5).setCash('a', 100_000).roll('a', 3, 4);
expect(game.state.phase).toBe('DEBT_RESOLUTION');
```

Se criou uma ação, ensine-a a `chooseRandomMove` em `src/testing/bot.ts`. É a simulação aleatória que encontra combinações em que ninguém pensou. Uma falha mostra a semente e a jogada: com a mesma semente, ela se repete.

## Verificar o multiplayer

- Sincronização é garantida por enviar o estado inteiro. Um dado novo que o cliente precise ver vai no `GameState`; um dado secreto precisa ser retirado em `toPublicState`.
- `apps/server/test/fullGame.test.ts` joga partidas inteiras pela rede e compara todos os clientes com o banco.
- Para um fluxo entre jogadores, use `e2e/support.ts` com `nextDice` e `arrange`.
