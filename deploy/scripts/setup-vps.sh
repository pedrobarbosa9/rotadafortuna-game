#!/usr/bin/env bash
# Prepara uma VPS com Ubuntu 24.04 para receber o jogo. Não publica nada.
#
# Uso: sudo [SSH_PORT=22] setup-vps.sh [--help]
#
# Pode ser repetido: o que já está pronto é mantido.
#
# O que faz: atualiza o sistema e liga as atualizações de segurança automáticas; cria 2 GB de swap se a
# memória for pouca; instala Node.js 22, Nginx, Certbot, firewall e fail2ban; cria o usuário "rota" e as
# pastas; copia a configuração inicial para /etc/rota-da-fortuna.env (só se não existir).
#
# SSH_PORT: informe se você mudou a porta do SSH. As portas em que o SSH já escuta são sempre liberadas
# antes de ligar o firewall, para você não ficar do lado de fora.
#
# O que NÃO faz: não desliga o login por senha no SSH. No fim, ele mostra como fazer isso depois de você
# testar a entrada por chave.
set -euo pipefail
here=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
. "$here/lib.sh"

case ${1:-} in
  '') ;;
  -h | --help) show_help && exit 0 ;;
  *) fail "Opção desconhecida: $1. Veja --help." ;;
esac

NODE_MAJOR=22
MIN_NODE=22.12.0

need_root
# shellcheck source=/dev/null
. /etc/os-release
[ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = 24.04 ] ||
  fail "Este script foi feito para o Ubuntu 24.04. Aqui é ${PRETTY_NAME:-outro sistema}."
case ${SSH_PORT:-22} in *[!0-9]*) fail "SSH_PORT precisa ser um número." ;; esac

info "Atualizando o sistema. Pode levar alguns minutos."
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
# Mantém os arquivos de configuração que você tiver mudado (o do SSH, por exemplo).
apt_get() { apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$@"; }
apt-get update -q
apt_get -q upgrade
apt_get -q install ca-certificates curl gnupg git jq openssl nginx certbot python3-certbot-nginx ufw \
  fail2ban logrotate unattended-upgrades

cat >/etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF
systemctl enable --now unattended-upgrades >/dev/null 2>&1
ok "Sistema atualizado; correções de segurança passam a ser automáticas."

# --- Memória ---------------------------------------------------------------------------------------
memory_mb=$(awk '/^MemTotal:/ { print int($2 / 1024) }' /proc/meminfo)
if [ -n "$(swapon --noheadings --show=NAME)" ]; then
  ok "Já há swap."
elif [ "$memory_mb" -gt 2100 ]; then
  ok "$memory_mb MB de memória: não precisa de swap."
elif [ "$(free_mb /)" -lt 5000 ]; then
  warn "Pouco disco para criar swap. Com $memory_mb MB de memória, o build pode falhar."
else
  info "$memory_mb MB de memória: criando 2 GB de swap para o build caber."
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  if swapon /swapfile; then
    grep -q '^/swapfile ' /etc/fstab || printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
    # Só usa a swap em aperto: o jogo no ar continua na memória.
    printf 'vm.swappiness=10\n' >/etc/sysctl.d/60-rota-da-fortuna.conf
    sysctl -q -p /etc/sysctl.d/60-rota-da-fortuna.conf
    ok "Swap criada."
  else
    rm -f /swapfile
    warn "Esta VPS não permite swap. Com $memory_mb MB de memória, o build pode falhar."
  fi
fi

# --- Node.js ---------------------------------------------------------------------------------------
# O Ubuntu 24.04 traz o Node 18, antigo demais. Este é o repositório oficial da NodeSource, com a chave
# dela valendo só para ele.
install -d -m 755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
chmod 644 /etc/apt/keyrings/nodesource.gpg
printf 'deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_%s.x nodistro main\n' "$NODE_MAJOR" \
  >/etc/apt/sources.list.d/nodesource.list
apt-get update -q
apt_get -q install nodejs
node_version=$(/usr/bin/node -p process.versions.node)
[ "$(printf '%s\n%s\n' "$MIN_NODE" "$node_version" | sort -V | head -n 1)" = "$MIN_NODE" ] ||
  fail "O Node instalado é o $node_version, e o jogo precisa do $MIN_NODE ou mais novo."
ok "Node.js $node_version."

# --- Usuário e pastas ------------------------------------------------------------------------------
id "$APP_USER" >/dev/null 2>&1 ||
  useradd --system --user-group --home-dir "$CACHE_DIR" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
install -d -o root -g root -m 755 "$APP_ROOT" "$APP_ROOT/releases"
install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$DATA_DIR" "$BACKUP_DIR" "$CACHE_DIR"
install -d -o root -g root -m 755 /var/www/letsencrypt
if [ -e "$ENV_FILE" ]; then
  ok "$ENV_FILE já existe e foi mantido."
else
  install -o root -g "$APP_USER" -m 640 "$here/../env.production.example" "$ENV_FILE"
  ok "Configuração inicial em $ENV_FILE."
fi
chown "root:$APP_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"

# --- Logs ------------------------------------------------------------------------------------------
# O log do jogo traz códigos de sala. Trinta dias é o mesmo prazo prometido para as partidas.
install -d -m 755 /etc/systemd/journald.conf.d
cat >/etc/systemd/journald.conf.d/rota-da-fortuna.conf <<'CONF'
[Journal]
Storage=persistent
SystemMaxUse=300M
MaxRetentionSec=30day
CONF
systemctl restart systemd-journald
grep -qE 'create 0640' /etc/logrotate.d/nginx 2>/dev/null ||
  warn "O logrotate do Nginx não está como esperado. Veja deploy/logrotate/rota-da-fortuna."

# --- Firewall --------------------------------------------------------------------------------------
# O SSH primeiro, e em todas as portas em que ele já escuta: ligar o firewall sem isso trancaria você.
# No Ubuntu 24.04 quem escuta é o systemd (ssh.socket), por isso as três perguntas.
ssh_ports=$(
  {
    printf '%s\n' "${SSH_PORT:-}"
    sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' || true
    systemctl show -p Listen ssh.socket 2>/dev/null | grep -oE '[0-9]+ \(Stream\)' | cut -d' ' -f1 || true
    ss -Htlnp 2>/dev/null | awk '/"sshd"/ { sub(/.*:/, "", $4); print $4 }' || true
  } | sed '/^$/d' | sort -un
)
[ -n "$ssh_ports" ] || ssh_ports=22
ssh_ports=$(printf '%s' "$ssh_ports" | tr '\n' ' ')
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
# Sem aspas de propósito: uma porta por vez.
# shellcheck disable=SC2086
for port in $ssh_ports; do ufw allow "$port/tcp" comment 'SSH' >/dev/null; done
ufw allow 80/tcp comment 'HTTP (certificado e redirecionamento)' >/dev/null
ufw allow 443/tcp comment 'HTTPS' >/dev/null
ufw --force enable >/dev/null
if ufw status | grep -E '(^|[^0-9])3001([^0-9]|$)' | grep -q ALLOW; then
  warn "Há uma regra liberando a porta 3001. Remova-a: ela deixaria alguém contornar o Nginx."
fi
ok "Firewall ligado. Abertas: SSH ($ssh_ports), 80 e 443. O resto, inclusive a 3001, fechado."

cat >/etc/fail2ban/jail.d/rota-sshd.local <<CONF
[sshd]
enabled = true
backend = systemd
port = ${ssh_ports// /,}
maxretry = 5
findtime = 10m
bantime = 1h
CONF
systemctl enable fail2ban >/dev/null 2>&1
systemctl restart fail2ban
ok "fail2ban protegendo o SSH."

cat <<NOTE

Pronto. Próximos passos (docs/DEPLOY_LOCAWEB.md):
  1. Revise a configuração:   sudo nano $ENV_FILE
  2. Publique a versão:       sudo bash $here/deploy.sh --tarball ARQUIVO.tar.gz
  3. Ligue o HTTPS:           sudo bash $here/enable-https.sh SEU-NOME.duckdns.org --agree-tos

Recomendado, quando você já entrar por chave SSH (teste em OUTRA janela antes de fechar esta):
  printf 'PasswordAuthentication no\\n' | sudo tee /etc/ssh/sshd_config.d/00-sem-senha.conf
  sudo sshd -t && sudo systemctl reload ssh

Se o painel da hospedagem tiver um firewall próprio, libere nele as mesmas portas.
NOTE
[ ! -e /var/run/reboot-required ] || warn "O sistema pede para reiniciar: sudo reboot"
