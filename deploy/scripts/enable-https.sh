#!/usr/bin/env bash
# Configura o Nginx e o certificado HTTPS para o domínio.
#
# Uso: sudo enable-https.sh NOME.duckdns.org --agree-tos [--email VOCE@EXEMPLO.COM]
#
#   --agree-tos   você leu e aceita os termos da Let's Encrypt (https://letsencrypt.org/repository/).
#                 Só é preciso no primeiro certificado.
#   --email       opcional, para a conta da Let's Encrypt. Ela não avisa mais sobre vencimentos por
#                 e-mail: quem avisa é o healthcheck.sh.
#
# Antes: publique o jogo (deploy.sh) e aponte o domínio para o IP desta VPS em duckdns.org.
#
# Pode ser repetido, por exemplo depois de mudar os modelos do Nginx. Cada configuração é testada antes de
# valer; se o teste falhar, a anterior volta.
set -euo pipefail
here=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
. "$here/lib.sh"

TEMPLATES="$here/../nginx"
SITE=/etc/nginx/sites-available/rota-da-fortuna.conf
LIMITS=/etc/nginx/conf.d/00-rate-limits.conf
WEBROOT=/var/www/letsencrypt

domain='' email='' agreed=no
while [ $# -gt 0 ]; do
  case $1 in
    -h | --help) show_help && exit 0 ;;
    --agree-tos) agreed=yes ;;
    --email) email=${2:?"Falta o e-mail."} && shift ;;
    -*) fail "Opção desconhecida: $1. Veja --help." ;;
    *)
      [ -z "$domain" ] || fail "Informe um domínio só."
      domain=${1,,}
      ;;
  esac
  shift
done
[ -n "$domain" ] || fail "Informe o domínio. Veja --help."
printf '%s' "$domain" | grep -qE '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$' ||
  fail "\"$domain\" não é um domínio válido. Use só o nome, sem https:// nem barra."
need_root
for program in nginx certbot openssl getent; do need_command "$program"; done

# --- O domínio aponta para cá? ---------------------------------------------------------------------
address=$(getent ahostsv4 "$domain" | awk '{ print $1; exit }')
[ -n "$address" ] || fail "$domain ainda não tem endereço. Aponte-o para o IP da VPS em duckdns.org e espere alguns minutos."
case $address in
  10.* | 127.* | 0.* | 169.254.* | 192.168.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].* | 100.6[4-9].* | 100.[7-9][0-9].* | 100.1[01][0-9].* | 100.12[0-7].*)
    fail "$domain aponta para $address, que é um endereço de rede interna. Use o IPv4 público da VPS."
    ;;
esac
if ip -4 -o addr show | awk '{ print $4 }' | cut -d/ -f1 | grep -qxF "$address"; then
  ok "$domain aponta para esta VPS."
else
  warn "$domain aponta para $address, que não está nas interfaces desta máquina. Se não for o IP dela, a emissão vai falhar."
fi
[ "$(health_code)" = 200 ] || warn "O jogo não está respondendo. O HTTPS será configurado mesmo assim; publique com o deploy.sh."

# --- Nginx -----------------------------------------------------------------------------------------
# Põe o modelo no lugar, testa e recarrega. Se o teste falhar, desfaz: um erro aqui derrubaria o site.
apply_site() {
  local saved
  saved=$(mktemp -d)
  cp -a "$SITE" "$saved/site" 2>/dev/null || true
  cp -a "$LIMITS" "$saved/limits" 2>/dev/null || true
  install -o root -g root -m 644 "$TEMPLATES/00-rate-limits.conf" "$LIMITS"
  sed "s/__DOMAIN__/$domain/g" "$TEMPLATES/$1" >"$SITE"
  chmod 644 "$SITE"
  ln -sfn "$SITE" /etc/nginx/sites-enabled/rota-da-fortuna.conf
  # A página de boas-vindas do Ubuntu disputa o "default_server" com a nossa.
  rm -f /etc/nginx/sites-enabled/default
  if ! nginx -t; then
    if [ -e "$saved/site" ]; then cp -a "$saved/site" "$SITE"; else rm -f "$SITE" /etc/nginx/sites-enabled/rota-da-fortuna.conf; fi
    if [ -e "$saved/limits" ]; then cp -a "$saved/limits" "$LIMITS"; else rm -f "$LIMITS"; fi
    rm -rf "$saved"
    fail "O Nginx recusou a configuração (motivo acima). A anterior foi mantida."
  fi
  rm -rf "$saved"
  systemctl enable nginx >/dev/null 2>&1
  systemctl reload-or-restart nginx
}

install -d -o root -g root -m 755 "$WEBROOT"
if [ ! -s "/etc/letsencrypt/live/$domain/fullchain.pem" ]; then
  [ "$agreed" = yes ] || fail "Para emitir o primeiro certificado, leia os termos e acrescente --agree-tos. Veja --help."
  info "Etapa 1: Nginx sem criptografia, só para provar que o domínio é seu."
  apply_site rota-da-fortuna-http.conf.template
  info "Etapa 2: pedindo o certificado."
  if [ -n "$email" ]; then account=(--email "$email"); else account=(--register-unsafely-without-email); fi
  # O "deploy-hook" fica gravado: a cada renovação, o Nginx passa a usar o certificado novo.
  certbot certonly --webroot -w "$WEBROOT" -d "$domain" --non-interactive --agree-tos "${account[@]}" \
    --deploy-hook 'systemctl reload nginx' ||
    fail "O certificado não foi emitido (motivo acima). Confira se a porta 80 está aberta também no painel da hospedagem."
fi
info "Ligando o HTTPS."
apply_site rota-da-fortuna-ssl.conf.template
# Lido pelo healthcheck.sh, para vigiar o vencimento do certificado. Não é segredo.
printf '%s\n' "$domain" >"$DOMAIN_FILE"
chmod 644 "$DOMAIN_FILE"

info "Ensaiando a renovação automática."
systemctl enable --now certbot.timer >/dev/null 2>&1 || true
certbot renew --dry-run --cert-name "$domain" --quiet ||
  warn "O ensaio da renovação falhou. O site está no ar, mas o certificado vence em semanas: resolva antes disso."

ok "Pronto: https://$domain"
info "Confira tudo: sudo bash $here/smoke-test-prod.sh $domain"
