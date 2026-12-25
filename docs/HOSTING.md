# Hospedar no próprio computador

Um computador hospeda, e os outros aparelhos só precisam do navegador.

- **Jogar:** [na rede de casa](#na-rede-de-casa), [pela internet](#pela-internet-com-túnel-da-cloudflare), [se não abrir](#se-não-abrir)
- **Manter:** [por que parou](#saber-por-que-o-jogo-parou), [atualizar](#atualizar-o-jogo), [backup](#backup-diário-no-windows), [se algo der errado durante o jogo](#se-algo-der-errado-durante-o-jogo)

## Na rede de casa

### 1. No computador que hospeda

```
npm run build
npm start
```

O terminal mostra dois endereços:

```
Rota da Fortuna 0.1.0 no ar em http://localhost:3001
Outros aparelhos da mesma rede: http://192.168.0.10:3001
```

**Abra o jogo pelo segundo endereço, inclusive neste computador.** Assim o convite copiado e o QR Code do lobby já servem para os outros. Se você abrir por `localhost`, o jogo avisa que o link não funciona fora daqui.

Se aparecer mais de um endereço, use o que começa igual ao do celular (veja nas configurações de Wi-Fi dele). Os demais costumam ser de máquinas virtuais ou VPN.

### 2. Firewall do Windows

Na primeira vez, o Windows pode perguntar se o Node.js tem acesso à rede. Permita em **redes privadas** e deixe as públicas desmarcadas. A rede da casa precisa estar como "Privada" em Configurações > Rede e Internet.

### 3. Nos outros aparelhos

Aponte a câmera para o QR Code do lobby, ou abra o endereço ou o link do convite. Cada pessoa usa o próprio aparelho.

Para testar com menos gente, cada janela abaixo vale como uma pessoa diferente:

- outro navegador (Chrome, Edge, Firefox);
- uma janela anônima;
- outra aba, escolhendo "Ou entre com outro apelido" em vez de "Voltar como...".

### Android pelo cabo

Para desenvolver ou testar sem depender do Wi-Fi. Exige a depuração USB ligada e o computador autorizado no aparelho.

```
adb devices
adb reverse tcp:3001 tcp:3001
```

Abra `http://localhost:3001` no Chrome do aparelho. Para ver erros da página, abra `chrome://inspect` no Chrome do computador. Ao terminar, `adb reverse --remove tcp:3001`.

O convite copiado assim aponta para `localhost` e só serve para aparelhos ligados do mesmo jeito.

## Pela internet, com túnel da Cloudflare

Para jogar com quem está em outra casa sem abrir a porta do roteador. O `cloudflared` sai do seu computador e a Cloudflare entrega um endereço `https`. Qualquer pessoa com o endereço abre a página; para entrar em uma sala é preciso o código.

No arquivo `.env`:

```
HOST=127.0.0.1
TRUST_PROXY=true
```

Depois, em duas janelas:

```
npm run start:log
cloudflared tunnel --url http://127.0.0.1:3001
```

**As duas linhas do `.env` andam juntas.** O túnel entrega todo mundo pelo endereço deste computador. Quem é quem vem no cabeçalho `X-Forwarded-For`: segundo a [documentação da Cloudflare](https://developers.cloudflare.com/fundamentals/reference/http-headers/), ela acrescenta o endereço do visitante **no fim** da lista, mesmo que ele mande uma lista inventada. O servidor lê só o último item.

| Sem | O que acontece |
| --- | --- |
| `TRUST_PROXY=true` | Todos parecem vir de um lugar só e dividem as mesmas 60 conexões e as mesmas tentativas de código |
| `HOST=127.0.0.1` | Alguém da sua rede pode falar direto com o servidor e inventar o próprio endereço |

### Antes da primeira partida assim

- As duas linhas do `.env` acima.
- `ROOM_RETENTION_DAYS=23` no `.env`, se usar o [backup diário](#backup-diário-no-windows).
- A suspensão automática do Windows desligada enquanto se joga.
- Uma partida curta com alguém em outra rede. É o único jeito de conferir o túnel, a rede móvel e o QR Code juntos.

### O endereço muda a cada vez

O túnel rápido (`trycloudflare.com`) sorteia um endereço novo sempre que o `cloudflared` inicia. Se ele fechar no meio de uma partida, **não há como voltar por ele**:

- o convite antigo deixa de abrir;
- o lugar de cada pessoa fica guardado no navegador, ligado ao endereço antigo. No novo, ele não a reconhece, e a partida em andamento não aceita novas entradas;
- a partida continua no banco, mas ninguém consegue retomá-la, nem se o jogo nunca tiver parado.

Reiniciar só o jogo não tem esse problema: com o túnel aberto, todos voltam sozinhos. Então **não feche a janela do `cloudflared`** até a partida acabar, e não deixe o computador suspender: a partida continua de onde parou quando ele acordar, mas até lá ninguém joga. Para um endereço que não muda é preciso um domínio próprio e um [túnel nomeado](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/).

A Cloudflare diz que o túnel rápido é para testes: não garante que fique no ar e recusa o que passar de [200 pedidos ao mesmo tempo](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Uma mesa usa uma conexão por pessoa.

## Saber por que o jogo parou

`npm start` só escreve na janela, e a mensagem some com ela. `npm run start:log` faz o mesmo e grava em `data/logs/rota.log`:

| No fim do log | O que houve |
| --- | --- |
| `Fim da execução: desligamento normal` | Ctrl+C ou a janela foi fechada. A linha anterior diz qual |
| `Fim da execução: o servidor caiu` | Um defeito, com o motivo nas linhas acima, ou alguém o encerrou à força |
| Nada. A vez seguinte começa com `A execução anterior não registrou o fim` | O computador apagou, reiniciou ou encerrou tudo de uma vez |

O arquivo é trocado a cada 5 MB, e ficam três antigos. O log identifica cada sala por um número interno, sem o código do convite. Mesmo assim traz detalhes deste computador: não o publique.

## Se algo der errado durante o jogo

1. **Não apague nada em `data/`.** As partidas estão lá, inclusive em `rota.db-wal`.
2. O jogo caiu, mas o túnel continua aberto: rode `npm run start:log`. Todos voltam sozinhos.
3. O túnel caiu: o endereço mudou, e a partida em andamento [não tem como ser retomada por ele](#o-endereço-muda-a-cada-vez). Comece outra.
4. Uma sala diz que a partida não pôde ser aberta: rode `npm run db:check`. Costuma ser uma versão antiga do jogo no ar.
5. O banco não abre: guarde uma cópia da pasta `data/` e siga [Restaurar](#restaurar).

## Atualizar o jogo

Desligue com Ctrl+C antes: com o jogo ligado, o Windows pode impedir a troca de um arquivo em uso, e a página quebraria para quem a abrisse no meio. Depois, nesta ordem:

```
npm run db:backup
git pull
npm install
npm run db:check
npm run build
npm run start:log
```

O `db:check` diz se as partidas gravadas abrem na versão nova. Se alguma não abrir, pare nele e volte à versão anterior: o banco ainda não foi tocado.

As telas que ficaram abertas reconectam sozinhas, e as partidas continuam. Quem estava com a página aberta recebe a versão nova sozinho, assim que fechar o que estiver escrevendo. Confira criando uma sala e lançando os dados uma vez.

**Para voltar atrás**, desligue, rode `git log --oneline` para achar o commit anterior e `git checkout` com o número dele, depois `npm install`, `npm run build` e `npm run start:log`. Quando quiser a versão nova de novo, `git checkout main`. Só restaure a cópia do banco se a versão antiga não abrir as partidas: tudo o que foi jogado depois da cópia se perde.

## Backup diário no Windows

`npm run db:backup` copia o banco com o jogo ligado. `scripts\daily-backup.ps1` faz isso e apaga cada cópia antes que ela complete 7 dias, mas só depois que a nova deu certo. O resultado de cada vez fica em `data\backups\backup.log`.

Primeiro, uma vez à mão:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\daily-backup.ps1
```

Para rodar todo dia às 4h, cole em um PowerShell aberto na pasta do projeto. Não precisa ser administrador:

```powershell
$script = (Resolve-Path scripts\daily-backup.ps1).Path
$action = New-ScheduledTaskAction -Execute powershell.exe -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At 4am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "Rota da Fortuna - backup" -Action $action -Trigger $trigger -Settings $settings
```

`-StartWhenAvailable` faz a cópia assim que o computador ligar, se ele estava desligado às 4h. Assim agendada, ela só roda com você conectado ao Windows. Para conferir ou apagar: Agendador de Tarefas > Biblioteca.

**Com backup, ponha `ROOM_RETENTION_DAYS=23` no `.env`.** A página promete apagar tudo em 30 dias. Uma sala sai do banco no dia 23 e da última cópia no dia 30. Com o padrão de 30, ela ainda estaria em uma cópia no dia 37.

**A regra é uma soma:** `ROOM_RETENTION_DAYS` mais os dias de cópia não podem passar de 30. Para apagar cópias à mão, inclusive as que você levou para outro lugar:

```
npm run db:prune -- --days 7 --dry-run
npm run db:prune -- --days 7
```

O primeiro só mostra o que sairia. O segundo pergunta antes de apagar (`--yes` dispensa a pergunta, e `--dir` aponta outra pasta). Só saem arquivos com o nome que o jogo dá às cópias.

**A limpeza do banco só acontece com o jogo ligado**: ao iniciar e a cada dez minutos. Se ele ficar semanas desligado, as salas antigas continuam no banco e nas cópias novas até você ligá-lo de novo.

As cópias ficam no mesmo disco. Para sobreviver a um defeito nele, copie `data\backups` para outro lugar de vez em quando, e apague lá também.

### Ensaiar a restauração

Uma cópia que nunca foi testada é só uma esperança. Uma vez por semana, com o jogo ligado ou não:

```
npm run db:restore-drill
```

Ele restaura a cópia mais recente em uma pasta temporária, com o mesmo programa que você usaria de verdade, e confere se as partidas abrem. Não toca no banco. Sai com erro se a cópia não voltar, se não houver cópia ou se a mais nova tiver mais de 48 horas, sinal de que o backup diário parou.

### Restaurar

Desligue o jogo e diga qual cópia:

```
npm run db:restore -- data/backups/rota-2026-12-21_04-00-00.db
npm start
```

O script confere a cópia, recusa se o jogo estiver ligado e guarda o banco atual em `data/backups` antes de trocar. Não copie o arquivo por cima à mão: os `rota.db-wal` e `rota.db-shm` que ficam ao lado são do banco antigo, e o jogo voltaria com as jogadas dele, não com as da cópia.

## Roteiro de teste

1. Crie a sala no computador e entre pelo celular com o QR Code.
2. Troque peão e cor nos dois e veja a mudança aparecer do outro lado.
3. Inicie e jogue duas rodadas. Compare saldos e posições nas telas.
4. Durante a vez de alguém, atualize a página dessa pessoa. Ela deve voltar ao mesmo lugar.
5. Bloqueie o celular por um minuto, jogue pelo computador e desbloqueie. A mesa se atualiza em até uns 3 segundos, sem tocar em nada.
6. Desligue o Wi-Fi do celular no meio de uma compra e ligue de novo. A compra vale uma vez só.
7. Proponha uma troca fora da sua vez e faça uma contraproposta.
8. Pare o servidor (Ctrl+C), rode `npm start` de novo e veja todos voltarem à partida.

## Se não abrir

| Sintoma | Causa provável |
| --- | --- |
| O celular não carrega a página | Está no 4G, em uma rede de convidados, ou o firewall bloqueou |
| Abre no computador, mas não no celular | O roteador isola os aparelhos ("isolamento de AP" ou "rede de visitantes") |
| A página abre e fica "Sem conexão com o servidor" | Um proxy ou VPN no aparelho está no caminho |
| As cores aparecem escuras e trocadas no Samsung Internet | O modo escuro dele repinta a página. As faixas dos bairros mantêm a cor, em tom mais claro, mas o resto muda. Use o Chrome ou desligue o modo escuro do navegador |
| "A porta 3001 já está em uso" | Há outra cópia aberta. Feche-a ou defina `PORT` no arquivo `.env` |

Quem estiver desenvolvendo pode usar `npm run dev`: o Vite mostra o endereço de rede, na porta 5173.

## Segurança

Isto é para redes em que você confia. A conexão é `http`, sem criptografia, e qualquer pessoa na mesma rede pode abrir o endereço. Entrar em uma sala exige o código.

**Não redirecione a porta do roteador para jogar pela internet.** Use o [túnel](#pela-internet-com-túnel-da-cloudflare) ou veja [DEPLOYMENT.md](DEPLOYMENT.md).
