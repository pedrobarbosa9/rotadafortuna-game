#!/usr/bin/env bash
# Confere o site publicado pelo lado de fora, como um visitante.
#
# Uso: smoke-test-prod.sh NOME.duckdns.org [--port-3001-from-here]
#
# Rode de preferência em OUTRO computador (no Windows, pelo Git Bash): de dentro da VPS o firewall não é
# posto à prova. Só precisa de bash, curl e openssl. Não cria sala nem altera nada.
#
#   --port-3001-from-here   testa também se a porta 3001 está fechada. Só tem sentido fora da VPS.
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

domain='' outside=no
for argument in "$@"; do
  case $argument in
    -h | --help) show_help && exit 0 ;;
    --port-3001-from-here) outside=yes ;;
    -*) fail "Opção desconhecida: $argument. Veja --help." ;;
    *)
      [ -z "$domain" ] || fail "Informe um domínio só."
      domain=$argument
      ;;
  esac
done
[ -n "$domain" ] || fail "Informe o domínio. Veja --help."
case $domain in */* | *:*) fail "Use só o nome, sem https:// nem barra." ;; esac
need_command curl

failures=0
# CURL_EXTRA serve para ensaiar o script contra um servidor local.
# shellcheck disable=SC2086
request() { curl -sS -m 15 ${CURL_EXTRA:-} "$@"; }
check() {
  if [ "$2" = "$3" ]; then ok "$1"; else
    warn "$1: esperava \"$3\", veio \"$2\"."
    failures=$((failures + 1))
  fi
}
status() { request -o /dev/null -w '%{http_code}' "$@" 2>/dev/null || true; }

site="https://$domain"
check "Saúde: o jogo e o banco respondem" "$(status "$site/api/health")" 200
check "Página inicial" "$(status "$site/")" 200

redirect=$(request -o /dev/null -w '%{http_code} %{redirect_url}' "http://$domain/sala/ABC234" 2>/dev/null || true)
case $redirect in
  "301 $site/sala/ABC234" | "308 $site/sala/ABC234") ok "HTTP leva ao mesmo endereço em HTTPS" ;;
  *)
    warn "HTTP deveria redirecionar para HTTPS, mas veio \"$redirect\"."
    failures=$((failures + 1))
    ;;
esac

headers=$(request -D - -o /dev/null "$site/" 2>/dev/null | tr -d '\r' || true)
# Um cabeçalho repetido é sinal de que o Nginx e o Node estão mandando o mesmo.
header_count() { printf '%s\n' "$headers" | grep -ci "^$1:" || true; }
for name in Content-Security-Policy X-Content-Type-Options Referrer-Policy X-Frame-Options Strict-Transport-Security; do
  check "Cabeçalho $name, uma vez só" "$(header_count "$name")" 1
done
check "Não revela a tecnologia do servidor (X-Powered-By)" "$(header_count X-Powered-By)" 0
check "Não revela a versão do Nginx" "$(printf '%s\n' "$headers" | grep -ciE '^server:.*[0-9]' || true)" 0

asset=$(request "$site/" 2>/dev/null | grep -oE '/assets/[A-Za-z0-9_-]+\.js' | head -n 1 || true)
if [ -n "$asset" ]; then
  cache=$(request -D - -o /dev/null "$site$asset" 2>/dev/null | tr -d '\r' | grep -ci '^cache-control:.*immutable' || true)
  check "Arquivos com nome único ficam em cache" "$cache" 1
else
  warn "A página não traz o arquivo do jogo."
  failures=$((failures + 1))
fi
check "Arquivos ocultos não existem (/.env)" "$(status "$site/.env")" 404

polling="$site/socket.io/?EIO=4&transport=polling"
check "Conexão do jogo por polling" "$(request "$polling" 2>/dev/null | grep -c '"sid"' || true)" 1
check "Origem de outro site é recusada" "$(status -H 'Origin: https://invasor.example' "$polling")" 403
check "Origem do próprio site é aceita" "$(status -H "Origin: $site" "$polling")" 200

# Depois do 101 a conexão fica aberta, e quem desiste é o curl, pelo tempo: o código de saída não importa.
upgrade=$(curl -sS -m 5 ${CURL_EXTRA:-} --http1.1 -o /dev/null -w '%{http_code}' -H "Origin: $site" \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$site/socket.io/?EIO=4&transport=websocket" 2>/dev/null || true)
check "WebSocket (101)" "$upgrade" 101

if [ "$outside" = yes ]; then
  if curl -s -m 5 -o /dev/null "http://$domain:3001/api/health"; then
    warn "A porta 3001 está aberta para a internet. Feche-a: ela contorna o Nginx."
    failures=$((failures + 1))
  else
    ok "A porta 3001 não responde daqui"
  fi
else
  info "Falta conferir de outra rede se a porta 3001 está fechada: repita lá com --port-3001-from-here."
fi

[ "$failures" -eq 0 ] || fail "$failures verificação(ões) falharam."
ok "Tudo certo em $site"
