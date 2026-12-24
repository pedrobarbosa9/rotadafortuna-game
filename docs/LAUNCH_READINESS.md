# Pronto para usar?

Situação em 24/12/2026. Atualize esta página quando algo daqui mudar, e não a cada versão.

| Uso | Situação |
| --- | --- |
| Na rede de casa, com amigos | Pronto |
| Com quem está em outra casa, pelo túnel da Cloudflare | Pronto no código. Falta a primeira partida de verdade por ele |
| Aberto ao público, em um servidor alugado | Não está pronto, nem é o plano. O que falta está em [DEPLOYMENT.md](DEPLOYMENT.md) |

## Antes da primeira partida pela internet

Só quem hospeda pode fazer, porque depende deste computador e de outras pessoas:

- [ ] `HOST=127.0.0.1` e `TRUST_PROXY=true` no `.env`, [as duas juntas](LOCAL_NETWORK.md#pela-internet-com-túnel-da-cloudflare).
- [ ] `ROOM_RETENTION_DAYS=23` no `.env`, se o backup diário for usado. Com o padrão, um apelido ficaria até 37 dias em uma cópia, e a página promete 30.
- [ ] Backup diário registrado no Agendador de Tarefas ([como fazer](LOCAL_NETWORK.md#backup-diário-no-windows)).
- [ ] Suspensão automática do Windows desligada enquanto se joga.
- [ ] Uma partida curta, de 20 minutos, com alguém em outra rede. É o único jeito de conferir o túnel, a rede móvel e o QR Code juntos.

Nada disso impede jogar em casa.

## O que foi conferido, e como

| O quê | Prova |
| --- | --- |
| Regras e dinheiro | Um juiz independente relê 480 partidas simuladas. Invariantes conferidos a cada jogada, também no jogo real |
| Quedas, disputas e reinícios | Testes com banco lento, banco que falha, processo morto e duas instâncias |
| Partida inteira pela interface | Do lobby à vitória, com páginas recarregadas, navegadores reabertos e reinícios do servidor. A última, em 23/12/2026, teve 690 turnos |
| Backup e restauração | O programa de verdade, com o banco danificado e com o jogo ligado |
| Voltar para a versão anterior | Partidas gravadas por uma abertas na outra, nos dois sentidos |
| Acessibilidade | Regras automáticas da WCAG 2.1 AA em todas as telas. Nenhuma pessoa com leitor de tela testou |
| Celular Android | Um Galaxy A55, em 19 e 20/12/2026. As telas que mudaram depois só passaram por emulação |
| iPhone | Só o motor do Safari, em emulação. Nenhum aparelho |

Os detalhes e os números de cada rodada estão em [AUDIT.md](AUDIT.md) e [TEST_PLAN.md](TEST_PLAN.md).

## O que ainda não se sabe

- **Se a economia agrada a pessoas.** O equilíbrio foi medido com bots. `npm run db:stats` resume as partidas de verdade: com umas 30 dá para decidir se algum valor precisa mudar.
- **Quanto pesa começar primeiro.** No modo com tempo, os bots mostram vantagem para quem joga antes ([números](ECONOMY.md#equilíbrio-medido)). Não foi corrigida, porque muda valores.
- **Se os avisos fora da tela chegam.** O envio foi testado com um serviço de mentira. Falta um aparelho de verdade, por `https`, com as chaves [preenchidas](DEPLOYMENT.md#avisos-fora-da-tela).
- **Como fica uma partida longa pelo túnel gratuito.** A Cloudflare não garante que ele fique no ar.

## Adiado por decisão

Contas, bate-papo, ranking, vários servidores ao mesmo tempo e PostgreSQL. Nenhum deles faz falta para uma mesa de amigos.

## Se algo der errado durante o jogo

1. **Não apague nada em `data/`.** As partidas estão lá, inclusive em `rota.db-wal`.
2. Veja o fim de `data/logs/rota.log` ([o que cada linha quer dizer](LOCAL_NETWORK.md#saber-por-que-o-jogo-parou)).
3. O jogo caiu, mas o túnel continua aberto: rode `npm run start:log`. Todos voltam sozinhos.
4. O túnel caiu: o endereço mudou, e a partida em andamento [não tem como ser retomada por ele](LOCAL_NETWORK.md#o-endereço-muda-a-cada-vez). Comece outra.
5. Uma sala diz que a partida não pôde ser aberta: rode `npm run db:check`. Costuma ser uma versão antiga do jogo no ar.
6. O banco não abre: guarde uma cópia da pasta `data/` e siga [Restaurar](LOCAL_NETWORK.md#restaurar).
