# Publicar na internet

Avaliação feita em dezembro de 2026. **Nada foi publicado nem contratado.** Para hospedar no próprio computador, veja [HOSTING.md](HOSTING.md). O passo a passo para uma VPS Ubuntu com Nginx e systemd está em [deploy/README.md](../deploy/README.md).

## Recomendação

Um único servidor Node com **disco persistente**, SQLite e um proxy com HTTPS na frente. Não é preciso mudar a arquitetura nem migrar para PostgreSQL para começar.

## Situação de cada ponto

| Ponto | Situação | O que falta |
| --- | --- | --- |
| Hospedagem Node.js | Pronto. Um processo serve página e jogo na mesma porta. Testado com instalação só de produção | Escolher um serviço que mantenha o processo sempre ligado. Funções sob demanda ("serverless") não servem |
| WebSocket | Pronto, com volta automática para HTTP quando a rede bloqueia | Confirmar que o proxy repassa o cabeçalho `Upgrade` |
| HTTPS | O servidor fala só HTTP, de propósito | Proxy ou hospedagem que forneça o certificado e redirecione `http` para `https` |
| Configuração | Tudo por variáveis, com padrões seguros (`.env.example`) | Definir `HOST`, `TRUST_PROXY` e `DATABASE_URL` (abaixo) |
| Persistência | Cada jogada é gravada antes de aparecer para alguém | O arquivo do banco precisa estar em disco que sobreviva a novas versões |
| Backup | `npm run db:backup`, testado com uma partida em andamento | Agendar, guardar a cópia em outro lugar e apagar as antigas (veja [Backup](#backup)) |
| Recuperação | Reiniciar não perde partidas; testado no meio de compra, leilão e negociação | Um supervisor que religue o processo se ele cair |
| Logs | Vão para a saída padrão, em texto ou em JSON (`LOG_FORMAT=json`). Tokens e hashes são apagados antes de escrever | Guardar, rotacionar e avisar alguém quando houver `[erro interno]` |
| Desligamento | Com `SIGTERM` ou `SIGINT`, termina de gravar e responder antes de sair (abaixo) | Dar ao processo pelo menos 10 segundos antes de matá-lo |
| Tratamento de erros | O jogador recebe mensagem pronta; o detalhe fica no log | Nada |
| Segurança das salas | Código de 6 caracteres (729 milhões de combinações) com limite de tentativas por IP; token de 256 bits guardado só como hash; 60 conexões simultâneas por IP | Nada. Contra inundação de verdade, o proxy ainda é a primeira barreira |
| Métricas | `GET /metrics`, no formato do Prometheus ([abaixo](#métricas)) | Apontar um coletor, se quiser gráficos |
| Cabeçalhos de segurança | O jogo manda a política de conteúdo (só conversa com o próprio endereço, e nenhum formulário tem destino), o isolamento de outras origens, `nosniff`, `no-referrer`, a recusa de câmera, microfone e localização, e `noindex` nos convites antigos. `robots.txt` também é dele | HSTS e `X-Frame-Options` ficam com o proxy (o kit de `deploy/` já os tem) |
| Verificação de saúde | `GET /api/health` pede ao banco a vez de gravar, sem alterar nada: 200 se responder, 503 se falhar ou demorar mais de 2 segundos | Apontar o monitor para ela |
| Várias instâncias | **Não suportado** | Ver abaixo |

## Configuração atrás de um proxy na mesma máquina

```
HOST=127.0.0.1
TRUST_PROXY=true
DATABASE_URL=file:/caminho/persistente/rota.db
```

`HOST=127.0.0.1` importa: sem isso a porta 3001 continua aberta e alguém pode contornar o proxy, inventando o próprio IP em `X-Forwarded-For` para escapar dos limites. Se o proxy estiver em outra máquina, libere a porta só para ele no firewall.

**Com proxy, `TRUST_PROXY=true` é obrigatório.** Sem ele, todo mundo parece vir do endereço do proxy e divide as mesmas 60 conexões e os mesmos limites de tentativa. Para mudar o teto, use `MAX_CONNECTIONS_PER_IP`. O padrão é folgado porque uma escola, uma empresa ou uma operadora de celular pode pôr muita gente atrás de um endereço só.

## Desligamento

Ao receber `SIGTERM` ou `SIGINT`, o servidor:

1. fecha a porta: ninguém novo entra;
2. termina de gravar e responder as jogadas que já tinham chegado, e ignora as que chegarem depois;
3. fecha as conexões, marca todos como ausentes e pausa os relógios no banco;
4. solta o banco e sai com código 0.

Se passar de 9 segundos, sai à força com código 1. Nada do que foi confirmado se perde: toda jogada é gravada antes de ser respondida. Quem clicou no meio do desligamento tem o comando reenviado se o servidor voltar em até 8 segundos, e ele vale uma vez só. Depois disso a pessoa vê um erro e clica de novo.

No Windows, `Ctrl+C` funciona e fechar a janela do terminal também, mas encerrar pelo Gerenciador de Tarefas mata o processo na hora. Isso também não corrompe o banco, e nenhuma jogada confirmada se perde: as últimas ficam em `rota.db-wal` e voltam no próximo início. **Não apague esse arquivo.**

## Logs

`LOG_FORMAT=json` escreve uma linha JSON por registro:

```json
{"time":"2026-12-20T10:00:00.000Z","level":"error","area":"erro interno","message":"...","room":"3f0c1f0e-6f3b-4c55-9d53-0c1f2a7b8e11","event":"game:action","detail":"..."}
```

| `area` | O que é | Alerta? |
| --- | --- | --- |
| `erro interno` | Defeito ao atender alguém. A pessoa viu "Algo falhou no servidor" | Sim |
| `saúde` | O banco parou de responder. Uma linha por queda, não por consulta | Sim |
| `partida ilegível` | Uma partida gravada não pôde ser aberta. Costuma ser um servidor mais antigo que o banco. Nada é apagado | Sim |
| `eventos ignorados` | Eventos gravados que esta versão não entende. Saíram do histórico, e a partida segue. Aparece se o servidor for mais antigo que o banco | Se repetir |
| `relógio`, `anfitrião`, `desconexão`, `destaques`, `limpeza` | Tarefa de fundo que falhou. `relógio` tenta de novo a cada 1,5 segundo e só escreve a primeira falha de cada motivo: uma linha pode ser um problema que continua | Se repetir |
| `http`, `servidor` | Página, inicialização ou um defeito que derrubou o programa | Sim |
| `operação` | Scripts do próprio jogo. Com erro, o banco não pôde ser preparado e o servidor nem iniciou | Sim |
| `tela` | Um erro na página de alguém: a tela quebrou e a pessoa pôde recarregar, ou um botão não fez o que devia. Quem escreve é o navegador, então não confie no texto. O código da sala é apagado | Se repetir |

`room` é o número interno da sala no banco. O código que as pessoas digitam não vai para o log, porque ele é o convite. Se alguém disser em que sala houve o problema, `SELECT id FROM Room WHERE code = 'ABC234'` dá o número a procurar.

Antes de escrever, o log troca os apelidos da sala por `[jogador N]`, na ordem da lista de participantes.

## Avisos fora da tela

Desligados até as três variáveis existirem. Não há conta a criar nem custo.

1. Gere as chaves: `npx web-push generate-vapid-keys`. Uma vez só: trocá-las desfaz as inscrições, que voltam quando cada pessoa abrir uma sala.
2. No `.env`, preencha `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`. O último é por onde o serviço de push acharia quem mantém o servidor. Pode ser o endereço `https` do jogo, e não precisa ser um e-mail.
3. Reinicie. O botão "Avisar quando for minha vez" aparece em Preferências e no fim da partida.

Só funcionam por `https`. Pelo endereço da rede local (`http://192.168...`) o navegador não os oferece, e a tela explica. No iPhone, só com o jogo na tela de início. O servidor precisa conseguir abrir conexões para fora, na porta 443.

## Contato de segurança

`SECURITY_CONTACT`, com um endereço `https://` ou `mailto:`, faz o servidor responder em `/.well-known/security.txt` por onde avisar de uma falha. Fica à vista de todos, então não use um e-mail pessoal. Vazia, o endereço responde 404. Só faz falta em um servidor aberto ao público.

## Métricas

`GET /metrics` responde no formato do Prometheus, na mesma porta do jogo:

| Métrica | O que diz |
| --- | --- |
| `rota_actions_total{type}`, `rota_action_duration_seconds{type}` | Ações executadas e quanto cada uma levou, por tipo |
| `rota_db_commit_duration_seconds`, `rota_db_commit_failures_total` | Gravações de jogada: tempo e falhas. **Falha acima de zero merece alerta** |
| `rota_clock_retries_total` | Relógios que não puderam ser gravados e foram tentados de novo |
| `rota_clock_gap_seconds` | Vezes em que o computador dormiu ou teve a hora acertada, e por quanto tempo |
| `rota_rooms_active`, `rota_rooms_loaded` | Salas com gente, e salas na memória |
| `rota_sockets_connected`, `rota_reconnects_total`, `rota_slow_connections_total` | Conexões abertas, voltas com token e conexões fechadas por não darem conta |
| `rota_flooding_connections_total` | Conexões cortadas por mandar mensagens demais. Passou de zero, alguém está atacando ou há um defeito na página |
| `rota_auctions_active`, `rota_trades_pending` | Leilões e propostas em aberto |
| `rota_client_errors_total` | Telas que quebraram |

Não há nada sobre quem joga: nem apelido, nem código, nem número de sala.

**Quem pode ler.** Sem `METRICS_TOKEN`, só um programa nesta máquina, direto na porta 3001. O que chega por um proxy ou túnel recebe 404, mesmo que o proxy esteja aqui também. Com `METRICS_TOKEN` (24 caracteres ou mais), todos precisam mandar `Authorization: Bearer <token>`. O nginx do kit bloqueia o endereço nos dois casos.

```
curl http://127.0.0.1:3001/metrics
```

### Migrações e reinício automático

Preparar o banco e servir o jogo são passos separados:

| Comando | O que faz |
| --- | --- |
| `npm run db:deploy` | Aplica as migrações pendentes. Sem nada a fazer, não escreve nada; o resto sai no formato de `LOG_FORMAT` |
| `npm run serve` | Só o servidor |
| `npm start` | Os dois, em ordem. É o certo para quem inicia à mão |

Um supervisor deve rodar `db:deploy` uma vez por versão, antes, e reiniciar só o `serve`. Uma migração que falha falha de novo a cada tentativa, e reiniciar os dois juntos ficaria nisso para sempre. O kit de `deploy/` já faz assim, com limite de tentativas.

O `npm` escreve algumas linhas em texto ao começar. Para um log só de JSON, use `npm run --silent` ou chame `node apps/server/dist/index.js` direto.

## SQLite ou PostgreSQL

| Fique no SQLite se | Migre para PostgreSQL se |
| --- | --- |
| houver um servidor só | precisar de mais de uma instância |
| a hospedagem oferecer disco persistente | o disco for apagado a cada nova versão |
| um backup por cópia de arquivo bastar | quiser backup contínuo gerenciado |

**Capacidade medida** neste computador, com servidor e clientes disputando o mesmo processo (um servidor dedicado tende a render mais):

| Mesas de 4 pessoas | Todas agindo sem parar | Tempo de resposta (mediana) |
| --- | --- | --- |
| 10 | 397 ações/s | 23 ms |
| 50 | 421 ações/s | 107 ms |
| 150 | 424 ações/s | 343 ms |

O teto fica perto de 420 ações por segundo, limitado pela gravação em disco. Antes do modo WAL, a mesma medida dava 185. Uma mesa de verdade faz cerca de uma ação a cada dois segundos: com 150 mesas nesse ritmo, a resposta mediana foi de 10 ms. Um começo pequeno usa uma fração disso.

Se migrar, os passos estão em [ARCHITECTURE.md](ARCHITECTURE.md#migrar-para-postgresql). Os testes que mais dependem do banco também rodam em PostgreSQL, em uma tarefa do GitHub (veja [TESTING.md](TESTING.md#postgresql)). Isso prova as gravações, não a operação: **o servidor de verdade nunca rodou com PostgreSQL**, e backup, restauração e `db:check` são só para SQLite.

## Uma instância por vez

Filas, salas e relógios vivem na memória do processo. Duas instâncias no mesmo banco não corrompem dinheiro nem títulos (testado), mas quem estiver em uma não recebe as jogadas da outra.

Por isso, ao atualizar, **desligue a versão antiga antes de ligar a nova**. Muitas hospedagens fazem o contrário por padrão ("rolling" ou "zero downtime"). A pausa é de segundos e as telas reconectam sozinhas.

**Antes de atualizar**, com o código novo já baixado e `npm install` feito, rode `npm run db:check`. Ele abre cada partida gravada como o servidor novo abriria e lista as salas que falhariam. Só lê, e pode rodar com o jogo ligado. Aceita também uma cópia: `npm run db:check -- caminho/da/copia.db`. Precisa das dependências de desenvolvimento, que o kit de `deploy/` retira da versão instalada: lá, rode-o na sua máquina, sobre uma cópia do banco.

O passo a passo no Windows está em [HOSTING.md](HOSTING.md#atualizar-o-jogo).

Partidas em andamento atravessam a atualização. **Voltar a uma versão anterior** pode não funcionar: se o formato da partida tiver mudado, o servidor antigo recusa abri-la, sem estragar nada, até a versão nova voltar.

## Backup

Funciona com o servidor ligado. Não copie `rota.db` pelo sistema operacional: com o jogo ligado, as últimas jogadas estão em `rota.db-wal`, e a cópia sairia sem elas ou inválida.

```
npm run db:backup
npm run db:backup -- /outro/lugar/copia.db
```

Sem caminho, a cópia vai para `data/backups/`, com data e hora no nome. O script confere a cópia antes de dar o nome final e se recusa a substituir um arquivo que já existe.

**Apague as cópias antigas.** A página promete que apelidos e partidas somem em 30 dias, e o `db:backup` não apaga nada sozinho. O prazo do banco e o das cópias se somam: com `ROOM_RETENTION_DAYS=23`, apague as de 7 dias. O kit de `deploy/` e o `scripts/daily-backup.ps1` já fazem isso, com `npm run db:prune`.

**Ensaie a restauração** uma vez por semana com `npm run db:restore-drill`: ele restaura a cópia mais recente em uma pasta temporária e confere se as partidas abrem, sem tocar no banco. Outra pasta de cópias vai como argumento. Fica fora do `npm run check` porque depende das cópias desta máquina.

Para restaurar, pare o servidor e rode `npm run db:restore -- caminho/da/copia.db`. O banco atual fica guardado em `data/backups`, e as partidas voltam ao ponto da cópia. Um teste restaura sobre um banco com `-wal` e `-shm` mais novos, deixados por um processo morto à força, e confere que o jogo sobe com os dados da cópia. No Linux com o kit, use `deploy/scripts/restore-backup.sh`, que faz o mesmo e cuida do serviço.

No Windows, o agendamento diário está em [HOSTING.md](HOSTING.md#backup-diário-no-windows).

## Antes de abrir para desconhecidos

Jogar com amigos exige só o que está acima. Para público aberto, faltam ainda:

1. Proteção contra inundação, no proxy. O limite por IP do servidor segura exageros, não um ataque.
2. Monitoramento com alerta de queda e de erro interno. O servidor já entrega os sinais (`/api/health` e logs em JSON); falta quem os observe.
3. Testes com celulares de verdade em redes móveis, em especial iPhone. O motor do Safari só foi testado no computador.

Já resolvido no código:

- **Aviso de privacidade** na página inicial e no convite, junto do campo de apelido. O prazo que a página mostra é a constante `ROOM_RETENTION_DAYS` de `packages/shared/src/limits.ts`. A variável de mesmo nome pode ser menor, para dar lugar às cópias de segurança, mas nunca maior.
- **Apelidos ofensivos** são recusados ao criar, entrar e trocar de apelido. É um filtro leve de termos óbvios em português: quem se esforçar passa, e nomes como Pinto são aceitos de propósito. A lista está em `apps/server/src/services/nicknames.ts`.

## Adiado de propósito

| O quê | Quando faria sentido |
| --- | --- |
| Backup contínuo (Litestream) | Se perder um dia de partidas passar a ser grave. Hoje a cópia diária basta, e ele pediria um lugar pago para guardar |
| PostgreSQL em produção | Se precisar de mais de uma instância, ou de um disco que não some |
| Várias instâncias | Quando uma não der conta. Ela aguenta cerca de 420 ações por segundo |
| Rastreamento distribuído (OpenTelemetry) | Quando houver mais de um processo. Com um só, as métricas e o log já dizem onde o tempo foi gasto |

O que se protege e de quem está em [THREAT_MODEL.md](THREAT_MODEL.md).

## Roteiro quando você autorizar

1. Escolher hospedagem com processo contínuo e disco persistente.
2. `npm ci && npm run build`, `npm run db:deploy` a cada versão e `npm run serve` como comando de início.
3. Configurar domínio, HTTPS e as variáveis acima.
4. Testar com duas pessoas em redes diferentes, incluindo uma em 4G.
5. Agendar o backup e restaurar uma cópia uma vez, para provar que funciona.
