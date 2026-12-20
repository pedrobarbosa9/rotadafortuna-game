# shellcheck shell=bash
# Partes comuns dos scripts de publicação. Não é executado sozinho: os outros o carregam.
#
# Os caminhos podem ser trocados por variável de ambiente só para testar os scripts fora da VPS. O sudo
# descarta essas variáveis por padrão.

APP_NAME=rota-da-fortuna
APP_USER=${APP_USER:-rota}
APP_ROOT=${APP_ROOT:-/opt/rota-da-fortuna}
DATA_DIR=${DATA_DIR:-/var/lib/rota-da-fortuna}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/rota-da-fortuna}
CACHE_DIR=${CACHE_DIR:-/var/cache/rota-da-fortuna}
ENV_FILE=${ENV_FILE:-/etc/rota-da-fortuna.env}
DOMAIN_FILE=${DOMAIN_FILE:-/etc/rota-da-fortuna-domain}

info() { printf '→ %s\n' "$*"; }
ok() { printf '✔ %s\n' "$*"; }
warn() { printf '! %s\n' "$*" >&2; }
fail() {
  printf '✖ %s\n' "$*" >&2
  exit 1
}

# Mostra o comentário do topo do script chamado, que é a ajuda dele.
show_help() {
  awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"
}

need_root() {
  [ "$(id -u)" -eq 0 ] || fail "Este script muda o sistema: rode com sudo."
}

need_command() {
  command -v "$1" >/dev/null 2>&1 || fail "Falta o programa \"$1\". Rode o setup-vps.sh primeiro."
}

# Lê NOME=valor do arquivo de ambiente, sem executá-lo: ele não é um shell. Vale a última ocorrência.
env_value() {
  local line
  line=$(grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1 || true)
  line=${line#*=}
  line=${line%$'\r'}
  case $line in
    \"*\") line=${line#\"} line=${line%\"} ;;
    \'*\') line=${line#\'} line=${line%\'} ;;
  esac
  printf '%s' "$line"
}

# Valor da variável, do ambiente (systemd) ou do arquivo (chamada à mão), ou o padrão.
setting() {
  local value=${!1:-}
  [ -n "$value" ] || value=$(env_value "$1")
  printf '%s' "${value:-$2}"
}

database_file() {
  local url
  url=$(setting DATABASE_URL "file:$DATA_DIR/rota.db")
  printf '%s' "${url#file:}"
}

health_url() { printf 'http://127.0.0.1:%s/api/health' "$(setting PORT 3001)"; }

# Código HTTP da verificação de saúde, ou 000 se ninguém respondeu.
health_code() {
  curl -s -o /dev/null -m 10 -w '%{http_code}' "$(health_url)" 2>/dev/null || true
}

# Espera até N segundos pelo "200". Devolve 1 se não vier.
wait_for_health() {
  local limit=$((SECONDS + $1))
  while [ "$SECONDS" -lt "$limit" ]; do
    [ "$(health_code)" = 200 ] && return 0
    sleep 1
  done
  return 1
}

free_mb() { df -Pm "$1" | awk 'NR == 2 { print $4 }'; }

# Executa como o usuário do jogo, com ambiente limpo. O NODE_ENV=production fica de fora de propósito:
# com ele, o "npm ci" deixaria de instalar o que o build precisa.
as_app() {
  local clean=(
    env -i "PATH=${APP_PATH:-/usr/local/bin:/usr/bin:/bin}" "HOME=$CACHE_DIR" "npm_config_cache=$CACHE_DIR/npm"
    CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 "DATABASE_URL=file:$(database_file)" LANG=C.UTF-8
    ${BUILD_NODE_OPTIONS:+"NODE_OPTIONS=$BUILD_NODE_OPTIONS"}
  )
  if [ "$(id -u)" -eq 0 ]; then runuser -u "$APP_USER" -- "${clean[@]}" "$@"; else "${clean[@]}" "$@"; fi
}

# Alerta opcional. A mensagem leva só o tipo do problema: nunca código de sala, apelido ou IP. O endereço
# vai por um arquivo temporário do shell, para não aparecer na lista de processos.
send_alert() {
  local url
  url=$(setting ALERT_WEBHOOK_URL "")
  [ -n "$url" ] || return 0
  case $url in
    https://*) ;;
    *) warn "ALERT_WEBHOOK_URL precisa começar com https://. O alerta não foi enviado." && return 0 ;;
  esac
  # "content" é o campo do Discord; "text", o do Slack. Cada um ignora o outro.
  jq -n --arg message "[Rota da Fortuna] $1" '{content: $message, text: $message}' |
    curl -fsS -m 15 -o /dev/null -H 'Content-Type: application/json' --data-binary @- \
      --config <(printf 'url = "%s"\n' "$url") ||
    warn "O alerta não pôde ser enviado."
}
