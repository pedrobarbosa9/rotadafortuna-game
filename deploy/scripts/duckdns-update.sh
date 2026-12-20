#!/usr/bin/env bash
# Informa ao DuckDNS o IP atual desta máquina. OPCIONAL e desligado por padrão.
#
# Uso: sudo duckdns-update.sh [--help]
#
# A VPS tem IPv4 fixo: basta preencher o IP uma vez na página do DuckDNS. Este script só serve se um dia
# você mudar de servidor ou o IP passar a variar. Para usar:
#
#   1. crie /etc/duckdns.env, com o token que aparece no topo da página do DuckDNS:
#        DUCKDNS_DOMAIN=seu-nome          (sem .duckdns.org)
#        DUCKDNS_TOKEN=...
#   2. sudo chown root:root /etc/duckdns.env && sudo chmod 600 /etc/duckdns.env
#   3. rode este script. Para repetir sozinho, agende no cron do root.
#
# O token dá controle total sobre os seus domínios: nunca o ponha no repositório.
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

case ${1:-} in
  '') ;;
  -h | --help) show_help && exit 0 ;;
  *) fail "Opção desconhecida: $1. Veja --help." ;;
esac

ENV_FILE=${DUCKDNS_ENV_FILE:-/etc/duckdns.env}
[ -r "$ENV_FILE" ] || fail "Falta $ENV_FILE, ou você não pode lê-lo. Veja --help."
mode=$(stat -c %a "$ENV_FILE")
[ "$mode" = 600 ] || [ "$mode" = 400 ] || fail "$ENV_FILE está com permissão $mode. Corrija: sudo chmod 600 $ENV_FILE"
name=$(env_value DUCKDNS_DOMAIN)
token=$(env_value DUCKDNS_TOKEN)
name=${name%.duckdns.org}
printf '%s' "$name" | grep -qE '^[a-z0-9-]+$' || fail "DUCKDNS_DOMAIN precisa ser só o nome, sem .duckdns.org."
printf '%s' "$token" | grep -qE '^[A-Za-z0-9-]+$' || fail "DUCKDNS_TOKEN está vazio ou tem caracteres estranhos."

# O endereço leva o token: vai pela entrada do curl, para não aparecer na lista de processos.
answer=$(printf 'url = "https://www.duckdns.org/update?domains=%s&token=%s&ip="\n' "$name" "$token" | curl -fsS -m 20 --config -) ||
  fail "O DuckDNS não respondeu."
[ "$answer" = OK ] || fail "O DuckDNS recusou a atualização. Confira o nome e o token."
ok "$name.duckdns.org aponta para o IP desta máquina."
