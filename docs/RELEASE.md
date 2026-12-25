# Antes de pôr uma versão no ar

Na ordem. Um passo que falha para a lista.

## 1. O código

- [ ] `git status` limpo, e o [CHANGELOG](../CHANGELOG.md) com a versão nova.
- [ ] `npm ci` seguido de `npm run check`: tipos, lint, testes e build.
- [ ] `npm run test:e2e`. Com o jogo no ar servido desta pasta, rode em uma cópia: o build troca os arquivos que ele entrega.
- [ ] Mudou regra, valor ou formato? `npm run test:property -- --num-runs 5000`.
- [ ] Mudou o mecanismo? `npm run test:mutation`, ou a rodada da noite no GitHub.
- [ ] `npm audit`.
- [ ] Mudou o formato da partida ou de um evento? A versão subiu, há migração e há uma partida da versão que sai em `apps/server/test/fixtures/`.

## 2. Os dados

- [ ] `npm run db:backup`. Anote o nome da cópia: é a ela que se volta.
- [ ] `npm run db:restore-drill`: a cópia abre.
- [ ] `npm run db:check`: as partidas gravadas abrem nesta versão. Se acusar uma, não atualize.

## 3. A troca

- [ ] Avise quem estiver jogando. A partida espera e volta sozinha.
- [ ] Pare o servidor com Ctrl+C, e não pelo Gerenciador de Tarefas.
- [ ] `npm run build` e `npm start` (ou `npm run start:log`). Com supervisor: `npm run db:deploy` e reinicie o `npm run serve`.

## 4. Está de pé?

- [ ] `curl http://127.0.0.1:3001/api/health` responde 200.
- [ ] Pelo endereço de verdade, em um celular: criar sala, entrar com outro aparelho, uma jogada de cada, recarregar a página no meio.
- [ ] Uma partida que já existia abre onde parou.
- [ ] O log não tem linha de erro nova.

## Voltar atrás

Só voltar o código basta se o formato da partida não mudou. Se mudou, a versão antiga se recusa a abrir as partidas novas, sem estragá-las: elas voltam junto com a versão nova. Volte também o banco (`npm run db:restore -- <cópia>`) apenas se ele estiver danificado, porque isso desfaz o que foi jogado depois da cópia.

Se alguém ficou sem jogar, anote a hora, o que as pessoas viram e a causa provada. Todo defeito vira um teste que falha sem a correção.
