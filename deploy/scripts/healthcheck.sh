#!/usr/bin/env bash
# Confere se o jogo está bem e avisa quando a situação muda.
#
# Uso: healthcheck.sh [--help]
#
# Roda a cada 3 minutos pelo rota-healthcheck.timer. À mão: sudo systemctl start rota-healthcheck
# e depois journalctl -u rota-healthcheck -n 20
#
# O que olha:
#   - http://127.0.0.1:3001/api/health responde 200 (o jogo e o banco);
#   - erros novos no log do jogo. Um só basta nas áreas "erro interno", "saúde", "partida ilegível",
#     "http" e "servidor"; nas tarefas de fundo, que tentam de novo sozinhas, a partir de três;
#   - o certificado HTTPS vale por mais 14 dias. A renovação é automática e acontece bem antes: chegar a
#     isso quer dizer que ela parou. A partir de fevereiro de 2027 eles passam a valer 64 dias;
#   - há pelo menos 500 MB livres no disco do banco.
#
# O alerta (ALERT_WEBHOOK_URL em /etc/rota-da-fortuna.env) sai só quando o conjunto de problemas muda,
# inclusive quando tudo volta ao normal. Ele não leva código de sala, apelido nem IP.
#
# Se a VPS inteira cair, ninguém roda isto: use também um monitor externo em /api/health.
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

case ${1:-} in
  '') ;;
  -h | --help) show_help && exit 0 ;;
  *) fail "Opção desconhecida: $1. Veja --help." ;;
esac

state_dir=${STATE_DIRECTORY:-/var/lib/rota-healthcheck}
[ -d "$state_dir" ] && [ -w "$state_dir" ] || fail "Sem acesso a $state_dir. Use: sudo systemctl start rota-healthcheck"
MIN_CERT_DAYS=14
MIN_FREE_MB=500
REPEATED=3

problems=()

# Uma atualização derruba o jogo por alguns segundos: só conta se continuar fora depois de um intervalo.
code=$(health_code)
if [ "$code" != 200 ]; then
  sleep "${RETRY_SECONDS:-15}"
  code=$(health_code)
fi
case $code in
  200) ;;
  503) problems+=("o banco não responde (503)") ;;
  000 | '') problems+=("o jogo está fora do ar") ;;
  *) problems+=("a verificação de saúde respondeu $code") ;;
esac

# Só o que apareceu desde a última vez. O "prisma migrate deploy" escreve em texto puro no mesmo log:
# "fromjson?" pula o que não é JSON.
now=$(date +%s)
since=$(cat "$state_dir/last-run" 2>/dev/null || true)
case $since in '' | *[!0-9]*) since=$((now - 300)) ;; esac
areas=$(
  { journalctl -u "$APP_NAME" --since "@$since" -o cat --no-pager 2>/dev/null || true; } |
    jq -R -r 'fromjson? | objects | select(.level == "error") | .area // "sem área"' | sort | uniq -c
)
while read -r count area; do
  [ -n "$area" ] || continue
  case $area in
    'erro interno' | 'saúde' | 'partida ilegível' | 'http' | 'servidor' | 'sem área') problems+=("erro no log: $area") ;;
    *) [ "$count" -lt "$REPEATED" ] || problems+=("falha repetida no log: $area") ;;
  esac
done <<<"$areas"
printf '%s\n' "$now" >"$state_dir/last-run"

domain=$(cat "$DOMAIN_FILE" 2>/dev/null || true)
if [ -n "$domain" ]; then
  certificate=$(openssl s_client -connect "${TLS_ADDRESS:-127.0.0.1:443}" -servername "$domain" </dev/null 2>/dev/null || true)
  if ! printf '%s' "$certificate" | openssl x509 -noout >/dev/null 2>&1; then
    problems+=("o HTTPS não respondeu com um certificado")
  elif ! printf '%s' "$certificate" | openssl x509 -noout -checkend $((MIN_CERT_DAYS * 86400)) >/dev/null 2>&1; then
    problems+=("o certificado HTTPS vence em menos de $MIN_CERT_DAYS dias")
  fi
fi

free=$(free_mb "$(dirname "$(database_file)")")
[ "$free" -ge "$MIN_FREE_MB" ] || problems+=("menos de $MIN_FREE_MB MB livres no disco")

summary=$(printf '%s\n' "${problems[@]}" | sed '/^$/d' | sort | paste -sd ';' - | sed 's/;/; /g')
previous=$(cat "$state_dir/problems" 2>/dev/null || true)
printf '%s\n' "$summary" >"$state_dir/problems"

if [ "$summary" != "$previous" ]; then
  if [ -n "$summary" ]; then
    send_alert "Problema: $summary. Veja: journalctl -u $APP_NAME -n 100"
  else
    send_alert "Tudo normal de novo."
  fi
fi
if [ -n "$summary" ]; then
  warn "$summary"
  exit 1
fi
ok "Tudo normal."
