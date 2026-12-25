# Rota da Fortuna

Jogo de tabuleiro imobiliário brasileiro para navegador, multiplayer online de 2 a 6 pessoas.
Nome provisório: trocar só em `packages/shared/src/brand.ts`.

## Comandos

```
npm install && npm run setup   primeira vez (gera o Prisma e cria o banco)
npm run dev                    servidor (3001) e interface (5173)
npm run build && npm start     tudo em um processo só, na porta 3001
npm run start:log              o mesmo, gravando em data/logs por que o servidor parou
npm run check                  tipos, lint, links, testes e build
npm test                       Vitest (regras, servidor e lógica da interface)
npm run test:e2e               Playwright (navegadores reais)
npm run test:e2e:partida       uma partida inteira pela interface (dezenas de minutos)
npm run test:visual            compara a mesa com imagens guardadas
npm run test:property          propriedades das regras com 5 mil casos (--num-runs, --seed)
npm run test:mutation          estraga as regras e vê se os testes percebem (de 6 a 25 minutos)
npm run test:postgres          testes do banco em PostgreSQL (precisa de TEST_POSTGRES_URL)
npm run simulate -- 150        equilíbrio econômico com bots
npm run docs:check             confere os links da documentação
npm run docs:economy           atualiza as tabelas de docs/ECONOMY.md
npm run db:migrate             nova migração após mudar prisma/schema.prisma
npm run db:backup              cópia do banco, mesmo com o servidor ligado
npm run db:restore -- x.db     volta para uma cópia, com o servidor desligado
npm run db:prune -- --days 7   apaga cópias antigas (--dry-run só mostra)
npm run db:restore-drill       ensaia a restauração da cópia mais recente, sem tocar no banco
npm run db:check               diz se as partidas gravadas abrem nesta versão, sem alterar nada
npm run db:stats               duração, ritmo e desfecho das partidas já jogadas, sem apelidos
```

Um teste só: `npx vitest run packages/game-engine/test/jail.test.ts`

## Onde fica cada coisa

| Caminho | Conteúdo |
| --- | --- |
| `packages/shared` | Tipos, schemas Zod, protocolo, marca, dinheiro |
| `packages/game-engine` | Regras puras, dados do tabuleiro, bots de teste |
| `apps/server` | Express, Socket.IO, salas, persistência |
| `apps/web` | React, Tailwind, tabuleiro em CSS e SVG |
| `e2e` | Testes de navegador e o servidor deles |
| `docs` | Regras, economia, arquitetura, protocolo, testes, decisões |

Antes de mexer em regras, leia `docs/RULEBOOK.md` e use a skill `board-game-engine`.

## Integridade: não negociável

1. **O servidor decide tudo.** O cliente envia intenções. Nunca aceite dele resultado, preço, saldo ou identidade.
2. **Regra mora em `packages/game-engine`.** Nunca em componente, serviço ou socket.
3. **O mecanismo é puro.** Sem `Date`, rede, disco ou `Math.random`. Tempo e sorteio chegam por parâmetro.
4. **Dinheiro é inteiro** e só muda de mãos por `Draft.transfer`.
5. **Só `settle()` e `finishGame()` escrevem `phase`.**
6. **Gravar antes de publicar.** Toda transição passa por `GameService.commit`. Toda escrita usa `$transaction` (o lint confere), e toda tarefa de sala passa por `RoomStore.run`.
7. **Segredos não saem:** ordem dos baralhos (`toPublicState`), tokens e seus hashes. O log também não leva código de sala nem apelido: passe `room.logContext`.
8. **Testes podem escolher os dados por código.** Nunca crie variável de ambiente ou rota que faça isso no servidor real.

## Convenções

- Código em inglês; textos de tela, comentários, testes e documentação em português.
- Comentários explicam o porquê, não o quê.
- Toda regra nova tem um `checkX` que devolve `null` ou `RuleError`. A execução e a interface usam o mesmo.
- Mensagens de erro dizem o que houve e o que fazer, prontas para o jogador.
- Componentes recebem dados e avisam eventos. Estado compartilhado em `services/store.ts`.
- Cor nunca é a única pista: acompanhe com motivo, ícone ou texto.
- Medidas do tabuleiro em `cqw`. `features/board/geometry.ts` espelha `styles/board.css`: mude os dois juntos (um teste compara).
- Nova dependência só se o código próprio for claramente pior.

## Cuidados

- O estado da partida é salvo em JSON e só entra no jogo por `hydrateGameState` (`apps/server/src/database/gameState.ts`). Qualquer mudança no formato sobe `GAME_STATE_VERSION` e ganha um passo em `MIGRATIONS`, mesmo um campo novo com `.default()` (um teste confere). Passo a passo em `docs/ARCHITECTURE.md`.
- Os eventos também são gravados, com versão própria (`EVENT_VERSION`, em `packages/shared/src/events.ts`). Mudou a forma de um? Suba a versão e escreva a migração.
- Mudou valores? Rode a simulação e atualize `docs/ECONOMY.md`.
- Mudou regra ambígua? Registre em `docs/RULEBOOK.md` como **Decisão**.
- `prisma` e `@prisma/client` ficam na mesma versão exata.
- Nada de nomes, textos ou arte de jogos comerciais existentes.
- Publicar na internet só com autorização explícita.
