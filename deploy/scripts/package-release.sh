#!/usr/bin/env bash
# Cria o pacote do jogo para enviar à VPS, a partir do último commit.
#
# Uso: package-release.sh [--ref RAMO_OU_TAG] [--output PASTA]
#
# O pacote sai do Git, e não da pasta: node_modules, .env, bancos e tudo o que o .gitignore exclui nunca
# entram. Por isso o que não foi commitado também fica de fora, e o script avisa.
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

ref=HEAD output=''
while [ $# -gt 0 ]; do
  case $1 in
    -h | --help) show_help && exit 0 ;;
    --ref) ref=${2:?"Falta o ramo ou a tag."} && shift ;;
    --output) output=${2:?"Falta a pasta."} && shift ;;
    *) fail "Opção desconhecida: $1. Veja --help." ;;
  esac
  shift
done
need_command git
root=$(git -C "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" rev-parse --show-toplevel)
output=$(cd "${output:-$root}" && pwd)
cd "$root"
commit=$(git rev-parse --verify --short "$ref^{commit}") || fail "Não encontrei \"$ref\" no Git."
[ -z "$(git status --porcelain)" ] || warn "Há mudanças sem commit. Elas NÃO entram no pacote."

# Nada disso deveria estar no Git. Se estiver, é melhor parar aqui do que na VPS.
forbidden=$(git ls-tree -r --name-only "$commit" | grep -E '(^|/)(\.env|node_modules/.*|.*\.(db|sqlite3?|pem|key))$' || true)
[ -z "$forbidden" ] || fail "O commit tem arquivos que não podem ser publicados: $forbidden"

file="$output/$APP_NAME-$(date +%Y%m%d-%H%M%S)-$commit.tar.gz"
# Fins de linha como no Git (LF), seja qual for a configuração desta máquina. Os testes de navegador não
# são usados no servidor.
git -c core.autocrlf=false -c core.eol=lf archive --format=tar.gz --prefix="$APP_NAME/" -o "$file" "$commit" -- . ':(exclude)e2e'
ok "Pacote: $file ($(($(stat -c %s "$file" 2>/dev/null || stat -f %z "$file") / 1024)) KB, commit $commit)"
info "Envie com: scp \"$file\" USUARIO@IP_DA_VPS:"
