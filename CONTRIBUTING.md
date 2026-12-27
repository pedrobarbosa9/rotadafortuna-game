# Como mudar o jogo

Leia antes [CLAUDE.md](CLAUDE.md), que tem as regras que não se negociam, e a seção da regra em [docs/RULEBOOK.md](docs/RULEBOOK.md). O livro vale mais que a memória de outros jogos do gênero. Nada de nomes, textos ou arte de jogos comerciais.

Antes de qualquer envio: `npm run check`. O índice da documentação está em [docs/README.md](docs/README.md).

## Adicionar ou trocar uma carta

Uma carta é dado, e não código.

1. Em `packages/game-engine/src/data/cards.ts`, use um `CardEffect` existente. O texto precisa citar o valor do efeito. Se o caminho pode passar pelo Início, precisa falar do salário.
2. São 16 em cada baralho. Entrou uma, sai outra.
3. **Partidas em andamento têm o baralho gravado.** Suba `GAME_STATE_VERSION` e, no passo da migração, troque a carta que saiu pela que entrou, no monte, no descarte e na mão de quem a guardou ([como](docs/ARCHITECTURE.md#mudar-o-formato-da-partida)).
4. Um efeito novo é um tipo em `CardEffect` (`packages/shared/src/domain.ts`), um `case` em `applyCardEffect`, um no juiz (`test/referee.ts`) e um teste em `cards.test.ts`. Nunca uma função dentro da carta.
5. Escolha o desenho dela em `CARD_ART` (`apps/web/src/features/stage/cardArt.ts`). Um teste cobra.

| Testes que cobram | Documentos |
| --- | --- |
| `data` (quantidade, texto igual ao efeito, salário), `cards`, `referee`, `legacy` (partidas antigas) | `npm run docs:economy` refaz a tabela. Meça o peso dela com `npm run simulate -- 1000 --without <id>` e anote em [ECONOMY.md](docs/ECONOMY.md). [CHANGELOG](CHANGELOG.md), em **Regras** e em **Formato da partida** |

Replays salvos com o baralho antigo deixam de abrir, com uma explicação. É o esperado.

## Adicionar ou trocar uma casa

O tabuleiro tem 40 casas, e isso está no desenho.

1. O percurso está em `data/board.ts`; preços e aluguéis, em `data/titles.ts`. Cada título aparece uma vez.
2. A curva precisa continuar subindo: preço, construção e aluguel de cada nível.
3. Um grupo tem de 2 a 4 terrenos. Um grupo novo precisa de cor (`components/art/palette.ts`) **e** de motivo (`components/art/Motif.tsx`).
4. Cartas que levam a uma casa usam `positionOf('id')`, e acompanham a mudança. Confira se alguma passou a cruzar o Início.
5. Um título novo entra livre nas partidas em andamento; um que saiu precisa de migração. Nos dois casos, suba `GAME_STATE_VERSION`.

| Testes que cobram | Documentos |
| --- | --- |
| `data`, `movement`, `referee`, `geometry` (o lugar de cada casa), `rentReason` (nenhum aluguel repetido na escritura), `layout` (o nome cabe), `legacy` | `npm run docs:economy`, a seção 3 do [RULEBOOK](docs/RULEBOOK.md), a simulação em [ECONOMY.md](docs/ECONOMY.md) e o [CHANGELOG](CHANGELOG.md) |

## Mudar uma regra

1. **Escreva primeiro no [RULEBOOK](docs/RULEBOOK.md).** Se havia mais de um jeito, anote como **Decisão**, com o motivo.
2. Um `checkX` que devolve `null` ou `RuleError`, usado pela execução e pela tela. A mensagem diz o que houve e o que fazer.
3. Não escreva `phase`: mude o que `settle()` lê. Dinheiro só por `draft.transfer`, peças só por `setLevel`.
4. Mude o **juiz** a partir do livro, sem olhar o código da regra. É ele que acusa quando os dois se separam.
5. Uma verdade nova entra em `findInvariantViolations`. Uma ação nova, em `offeredActions` (`test/arbitraries.ts`) e em `chooseRandomMove`: é assim que as propriedades a experimentam.
6. Um campo novo no estado sobe `GAME_STATE_VERSION`. Um evento que mudou de forma sobe `EVENT_VERSION`.

| Testes que cobram | Documentos |
| --- | --- |
| Os da regra (permitido e cada recusa), `referee*`, `propertyBased`, `simulation` e, depois de mexer no mecanismo, `npm run test:mutation` | [RULEBOOK](docs/RULEBOOK.md), a ajuda dentro do jogo (`apps/web/src/features/help/rulesText.ts`), [CHANGELOG](CHANGELOG.md). [DECISIONS](docs/DECISIONS.md), se foi uma escolha técnica |

## Criar uma regra opcional

Uma escolha a mais no lobby, desligada nos conjuntos prontos. `squarePrize` e `startingTitles` são bons modelos.

1. O campo em `tableRulesSchema` (`packages/shared/src/protocol.ts`), em `Ruleset` (`domain.ts`) e em `CLASSIC_RULES`, com o valor que mantém o jogo como é. `createRuleset` o leva para a partida.
2. O mesmo valor como `.default()` em `gameStateSchema` (`apps/server/src/database/gameState.ts`) e em `replayStartSchema` (`packages/shared/src/replay.ts`), para as partidas e os replays de antes.
3. O texto do lobby em `TABLE_RULES` e a frase do convite em `settingsSummary` (`features/lobby/settingsText.ts`). Se muda o que se espera do jogo, também em `differences`, na ajuda.
4. O valor sorteado em `arbitraryRules` (`test/arbitraries.ts`), uma mesa em `refereePresets` e a regra no juiz.
5. Desligada, ela não pode gastar um número do sorteador: os replays antigos mudariam.
6. Meça com `npm run simulate -- 1000 --rules '{"campo":valor}'` e anote em [ECONOMY.md](docs/ECONOMY.md#regras-opcionais).

## Mudar um valor

1. Valores gerais estão em `data/rulesets.ts`. Os que a mesa escolhe também têm limites em `RULE_LIMITS` (`packages/shared/src/limits.ts`).
2. Partidas em andamento guardam os valores com que começaram. Só as novas mudam.
3. `npm run simulate -- 1000` antes e depois, com a mesma quantidade. Olhe se a partida termina e se algum assento ganha vantagem maior que a margem.
4. Preços e aluguéis não ficam gravados na partida: mudá-los muda as que estão em andamento. Prefira fazer isso sem ninguém jogando.

| Testes que cobram | Documentos |
| --- | --- |
| `data`, `tableRules`, `refereePresets`, `simulation`, `help` | `npm run docs:economy`, os números da simulação em [ECONOMY.md](docs/ECONOMY.md) e o [CHANGELOG](CHANGELOG.md), em **Regras** |

## Mudar o protocolo

Schema em `packages/shared/src/protocol.ts`, esquema do aviso em `apps/server/test/serverEvents.ts` (o compilador cobra) e o caso em `apps/server/test/fuzz.test.ts`. Atualize [REALTIME_PROTOCOL](docs/REALTIME_PROTOCOL.md) e veja se abre uma linha do [THREAT_MODEL](docs/THREAT_MODEL.md).

## Mudar a tela

1. O componente recebe dados e avisa eventos. O que dá para calcular fica em um arquivo `.ts` ao lado, com teste em `apps/web/test`.
2. Antes de acrescentar uma informação, veja se ela já está em outro lugar e se interessa naquele momento. A mesa mostra o que ajuda a decidir agora.
3. Confira do celular pequeno ao monitor: `layout` procura texto cortado e botão coberto, e `mobile`, toque pequeno demais.
4. Mudou a mesa de propósito? `npm run test:visual -- --update-snapshots`, e olhe cada imagem.
