# Publicar em uma VPS da Locaweb

Roteiro para Ubuntu 24.04, Nginx, systemd e um nome gratuito do DuckDNS. Os arquivos estão em `deploy/`. O porquê de cada escolha está em [DEPLOYMENT.md](DEPLOYMENT.md).

**Nada disto foi executado em uma VPS de verdade.** Os scripts foram ensaiados no Windows, com imitações do `systemctl` e do `journalctl`. Nginx, Certbot, firewall e systemd serão postos à prova na primeira instalação: faça-a com calma, antes de convidar alguém.

## Onde fica cada coisa na VPS

| Caminho | Conteúdo |
| --- | --- |
| `/opt/rota-da-fortuna/current` | Atalho para a versão no ar, dentro de `releases/` |
| `/var/lib/rota-da-fortuna/rota.db` | O banco. Nenhuma atualização o apaga |
| `/var/backups/rota-da-fortuna/` | Cópias diárias |
| `/etc/rota-da-fortuna.env` | Configuração. Pode ter segredos: nunca vai para o Git |
| `/etc/nginx/sites-available/rota-da-fortuna.conf` | Site, gerado pelo `enable-https.sh` |

Nos comandos abaixo, troque `USUARIO`, `IP_DA_VPS` e `SEU-NOME`. Os scripts ficam em `/opt/rota-da-fortuna/current/deploy/scripts`, e todos respondem a `--help`.

## Primeira publicação

**1. Antes de começar.** VPS com Ubuntu 24.04, o IPv4 dela e acesso por SSH com `sudo`. Se o painel da hospedagem tiver firewall, libere 22, 80 e 443. Em [duckdns.org](https://www.duckdns.org), crie o nome e ponha nele o IPv4 da VPS.

**2. No Windows, crie o pacote e envie.** Ele sai do último commit: o que não foi commitado não vai.

```powershell
powershell -ExecutionPolicy Bypass -File deploy\scripts\package-release.ps1
```

```powershell
scp (Get-ChildItem rota-da-fortuna-*.tar.gz | Sort-Object LastWriteTime | Select-Object -Last 1) USUARIO@IP_DA_VPS:
```

**3. Na VPS, prepare o sistema.** Só na primeira vez. Se o SSH usa outra porta, acrescente `SSH_PORT=NUMERO` depois de `sudo`.

```bash
mkdir -p ~/rota && tar -xzf rota-da-fortuna-*.tar.gz -C ~/rota --strip-components=1
sudo bash ~/rota/deploy/scripts/setup-vps.sh
```

Antes de fechar essa janela, abra outra e confirme que o SSH ainda entra.

**4. Revise a configuração.** Os valores iniciais já servem. Só `ALERT_WEBHOOK_URL` depende de você.

```bash
sudo nano /etc/rota-da-fortuna.env
```

**5. Publique e ligue o HTTPS.** O `--agree-tos` quer dizer que você leu e aceita os [termos da Let's Encrypt](https://letsencrypt.org/repository/).

```bash
sudo bash ~/rota/deploy/scripts/deploy.sh --tarball ~/rota-da-fortuna-*.tar.gz
sudo bash /opt/rota-da-fortuna/current/deploy/scripts/enable-https.sh SEU-NOME.duckdns.org --agree-tos
```

**6. Confira de fora**, no seu computador, pelo Git Bash:

```bash
bash deploy/scripts/smoke-test-prod.sh SEU-NOME.duckdns.org --port-3001-from-here
```

**7. Jogue uma partida** com duas pessoas em redes diferentes, uma delas em 4G. Reinicie a VPS (`sudo reboot`) e veja se o jogo volta sozinho. Restaure uma cópia uma vez.

## Atualizar

Crie e envie o pacote novo como no passo 2. Na VPS:

```bash
sudo bash /opt/rota-da-fortuna/current/deploy/scripts/deploy.sh --tarball ~/NOME-DO-PACOTE.tar.gz
```

A versão nova é montada com a antiga no ar: se o build falhar, ninguém percebe. Depois o banco é copiado, a antiga para, a nova inicia. A pausa é de segundos e as telas reconectam sozinhas.

Com `--repo URL --ref RAMO`, a própria VPS baixa o código. Em repositório privado isso exige uma chave de implantação só de leitura; o pacote é mais simples.

Se você mudou algo em `deploy/nginx/`, rode também o `enable-https.sh` de novo. O `deploy.sh` não mexe no Nginx.

## Voltar atrás

Se a versão nova não responder em 30 segundos, o `deploy.sh` mostra o log e os comandos exatos. Em geral:

```bash
ls /opt/rota-da-fortuna/releases
sudo systemctl stop rota-da-fortuna
sudo ln -sfn /opt/rota-da-fortuna/releases/VERSAO-ANTERIOR /opt/rota-da-fortuna/current
sudo systemctl reset-failed rota-da-fortuna
sudo systemctl start rota-da-fortuna
```

| O que a versão nova mudou | O que mais é preciso |
| --- | --- |
| Só código | Nada |
| A estrutura do banco (o `deploy.sh` avisa) | Em vez de iniciar, restaure a cópia feita antes da troca. Perde-se o que foi jogado depois dela |
| O formato das partidas (o `deploy.sh` avisa) | As partidas jogadas na versão nova só abrem quando ela voltar, ou com a cópia restaurada |

## Cópias de segurança

Uma por dia, por volta das 4h20, com o jogo no ar.

```bash
sudo systemctl start rota-backup && journalctl -u rota-backup -n 5
sudo ls -lh /var/backups/rota-da-fortuna
```

Elas estão no mesmo disco do banco. De vez em quando, guarde uma fora:

```bash
sudo install -m 600 -o "$USER" /var/backups/rota-da-fortuna/rota-DATA.db ~/
```

```powershell
scp USUARIO@IP_DA_VPS:rota-DATA.db .
```

Para restaurar. Sem `--confirm`, ele só confere a cópia:

```bash
sudo bash /opt/rota-da-fortuna/current/deploy/scripts/restore-backup.sh /var/backups/rota-da-fortuna/rota-DATA.db --confirm
```

## Acompanhar

```bash
systemctl status rota-da-fortuna
sudo bash /opt/rota-da-fortuna/current/deploy/scripts/check-logs.sh --errors --minutes 1440
journalctl -u rota-healthcheck -n 5
systemctl list-timers 'rota-*'
```

O log traz o código da sala, que também é o convite. Apague-o antes de mostrar o log a alguém.

A cada 3 minutos a VPS confere o jogo, os erros novos, o certificado e o disco. Para ser avisado, ponha o endereço de um webhook (Discord, Slack) em `ALERT_WEBHOOK_URL`. Ele é um segredo e só recebe o tipo do problema.

Se a VPS inteira cair, ela não avisa ninguém. Cadastre `https://SEU-NOME.duckdns.org/api/health` em um monitor externo, como o UptimeRobot.

O sistema instala sozinho as correções de segurança do Ubuntu, mas não as do Node.js. Uma vez por mês: `sudo apt-get update && sudo apt-get upgrade`, e depois `sudo systemctl restart rota-da-fortuna`.

## Privacidade

A página promete apagar apelidos e partidas após 30 dias sem atividade. Esse prazo tem duas partes, em `/etc/rota-da-fortuna.env`:

| Variável | Valor | O que faz |
| --- | --- | --- |
| `ROOM_RETENTION_DAYS` | 23 | Dias sem atividade até a sala sair do banco |
| `BACKUP_RETENTION_DAYS` | 7 | Idade que nenhuma cópia diária ultrapassa |

**Se mudar um, mantenha a soma em até 30.** Na prática, isso dá seis cópias diárias guardadas. Se a cópia do dia falhar, as antigas não são apagadas, e o alerta sai: resolva logo, porque o prazo para de ser cumprido.

O log de acesso do Nginx corta o fim do IP e esconde o código da sala. O de erros não permite isso e some em 14 dias. O do jogo some em 30. As cópias que você levar para outro lugar, apague você.

## Limites do DuckDNS

- É um serviço gratuito, sem garantia de funcionamento. Se ele cair, o site some, mesmo com a VPS no ar.
- Redes de empresas e escolas, e alguns antivírus, bloqueiam `duckdns.org` inteiro, porque golpistas também o usam. Para quem estiver numa dessas, o jogo parece fora do ar.
- O token do DuckDNS dá controle sobre o nome. A VPS não precisa dele, porque o IP é fixo.

**Para usar um domínio próprio** (`.com.br`, no Registro.br): crie um registro `A` com o IP da VPS e rode o `enable-https.sh` com o nome novo. `ALLOWED_ORIGINS` continua vazia. O nome antigo deixa de responder, e o navegador guarda o lugar de cada pessoa por endereço: troque quando ninguém estiver jogando.

## Se algo der errado

| Sintoma | Onde olhar |
| --- | --- |
| O certificado não sai | A porta 80 precisa estar aberta também no painel da hospedagem, e o nome, apontar para o IP certo |
| `502 Bad Gateway` | O jogo não está no ar: `journalctl -u rota-da-fortuna -n 50` |
| A página abre, mas fica em "reconectando" | `smoke-test-prod.sh`: veja as linhas de polling, de origem e de WebSocket. Costuma ser o Nginx sem repassar `Upgrade` ou `Host` |
| Erro `429` | Muita gente no mesmo IP. Os limites estão em `deploy/nginx/00-rate-limits.conf`, e o de conexões, em `MAX_CONNECTIONS_PER_IP` |
| O build termina com `Killed` ou falta de memória | `free -h` deve mostrar a swap. Tente `sudo BUILD_NODE_OPTIONS=--max-old-space-size=768 bash …/deploy.sh …` |
