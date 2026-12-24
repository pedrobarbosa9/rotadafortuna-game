# Mudanças

Quatro seções fixas por versão. **Regras** muda como se joga. **Formato da partida** diz se dá para voltar atrás. **Operação** interessa a quem hospeda. **Interface** é o que se vê.

## Ainda sem versão

### Regras

- Cada mesa escolhe um conjunto pronto (Clássica, Rápida ou Maratona) ou muda dez valores: dinheiro inicial, salário, fiança, prazo da decisão, leilão e a duração dele, dobra do grupo completo, casas antes do hotel, aluguel do hotel e seguir sem quem parou. A Clássica continua igual.
- Bots ocupam lugares livres ou jogam por quem caiu, até a volta.
- O limite de três propostas abertas aparece antes de montar a quarta, e não só ao enviar.

### Formato da partida

- **Versão 3.** Partidas das versões 1 e 2 abrem e viram 3. Depois de jogadas aqui, o servidor anterior se recusa a abri-las, sem estragá-las.
- Os eventos passam a ter versão própria (`v`), a partir da 1.
- Cada jogada grava também um passo, para o replay. Partidas que já estavam em andamento terminam sem replay.
- Quatro migrações novas no banco: senha da sala, bots, passos da partida e avisos. O `npm start` as aplica sozinho.

### Operação

- `npm run db:prune`, `db:restore-drill` e `db:stats` novos ou ampliados, com `--json` no último.
- `GET /metrics` no formato do Prometheus, com `METRICS_TOKEN` opcional.
- `MAX_LOADED_ROOMS`: salas vazias saem da memória. Conexões que não dão conta de receber são fechadas.
- Avisos fora da tela, desligados até preencher `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`.
- Endereços que não existem respondem pelo jogo, em português e com a mesma política de segurança.
- `/.well-known/security.txt`, se `SECURITY_CONTACT` estiver preenchida, e `/licencas.txt`.
- O log troca apelidos e nunca mostra o código da sala.
- O código da sala passa a ir depois do `#` no convite. Links antigos continuam abrindo.
- No GitHub: testes por propriedades e de mutação à noite, PostgreSQL e comparação de imagens.

### Interface

- Senha da sala, bots, "Aprender jogando", dicas na primeira vez e um "?" em cada painel.
- Assistir sem jogar, se a sala deixar. Replay para rever, salvar e abrir de novo.
- Reações prontas, resultado em imagem ou texto e o valor estimado de cada proposta.
- Dá para adicionar o jogo à tela de início, e ele abre sem rede. Avisos de "é sua vez", sons e padrões realçados, tudo em Preferências e desligado de início.

## 0.1.0: 19 a 24/12/2026

### Regras

- Partida completa de 2 a 6 pessoas: 40 casas, 32 cartas, detenção, construções, hipotecas, negociação, falência, leilão opcional e partida com relógio.
- Com relógio, cada decisão tem prazo, e o jogo conclui o turno de quem não age. No fim do tempo, as dívidas em aberto são quitadas antes de somar o patrimônio.
- A mesa pode seguir sem quem caiu ou parou de agir.

### Formato da partida

- Versão 2, com migração da 1. Um servidor mais velho recusa a partida mais nova em vez de estragá-la.

### Operação

- Cópia de segurança, restauração, conferência (`db:check`) e log em arquivo no Windows. Kit para uma VPS em `deploy/`, ainda sem prova real.
- Salas apagadas somem também do arquivo do banco.

### Interface

- Mesa de computador e de celular, em pé e deitado. Convite por código, link e QR Code. Regras dentro do jogo.
