#!/usr/bin/env bash
# Publica ou atualiza o jogo nesta VPS.
#
# Uso:
#   sudo deploy.sh --tarball rota-da-fortuna-AAAAMMDD-HHMMSS.tar.gz
#   sudo deploy.sh --repo URL [--ref RAMO_OU_TAG]
#
# O pacote é criado no seu computador pelo package-release.ps1 (Windows) ou package-release.sh. Com --repo,
# a VPS precisa ter acesso ao repositório (em um privado, uma chave de implantação só de leitura).
#
# Como funciona:
#   1. prepara a versão nova em /opt/rota-da-fortuna/releases/DATA, com a antiga ainda no ar. Se a
#      instalação ou o build falhar, ninguém percebe;
#   2. copia o banco;
#   3. para a versão antiga POR COMPLETO, troca o atalho "current" e inicia a nova. Duas ao mesmo tempo
#      não se enxergam (docs/DEPLOYMENT.md). A pausa é de segundos, e as telas reconectam sozinhas;
#   4. espera a verificação de saúde. Se não vier, mostra o log e como voltar atrás.
#
# Nunca apaga o banco, as cópias nem /etc/rota-da-fortuna.env.
#
# Variáveis opcionais: KEEP_RELEASES (versões guardadas, padrão 2), MIN_FREE_MB (padrão 1500) e
# BUILD_NODE_OPTIONS (por exemplo "--max-old-space-size=768", se o build ficar sem memória).
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

KEEP_RELEASES=${KEEP_RELEASES:-2}
MIN_FREE_MB=${MIN_FREE_MB:-1500}
UNIT_DIR=${UNIT_DIR:-/etc/systemd/system}
PRISMA=node_modules/prisma/build/index.js

tarball='' repo='' ref=''
release='' previous='' saved_copy='' has_migrations=no format_changed=no

check_environment() {
  [ -f "$ENV_FILE" ] || fail "Falta $ENV_FILE. Rode o setup-vps.sh primeiro."
  # Só os nomes: valores podem ser segredos.
  [ "$(env_value HOST)" = 127.0.0.1 ] || fail "Em $ENV_FILE, HOST precisa ser 127.0.0.1: sem isso dá para contornar o Nginx."
  [ "$(env_value TRUST_PROXY)" = true ] || fail "Em $ENV_FILE, TRUST_PROXY precisa ser true: sem isso todos dividem o mesmo limite."
  [ "$(env_value LOG_FORMAT)" = json ] || fail "Em $ENV_FILE, LOG_FORMAT precisa ser json: a verificação de erros depende dele."
  [ "$(env_value PORT)" = 3001 ] || fail "Em $ENV_FILE, PORT precisa ser 3001, a porta que os modelos do Nginx usam."
  case $(env_value DATABASE_URL) in
    "file:$APP_ROOT"/*) fail "DATABASE_URL aponta para dentro de $APP_ROOT: o banco sumiria junto com a versão." ;;
    file:/*) ;;
    *) fail "DATABASE_URL precisa ser um caminho absoluto, como file:$DATA_DIR/rota.db." ;;
  esac
  [ "$(free_mb "$APP_ROOT")" -ge "$MIN_FREE_MB" ] ||
    fail "Há só $(free_mb "$APP_ROOT") MB livres, e o build precisa de $MIN_FREE_MB. Veja o que ocupa: sudo du -xh / | sort -h | tail"
}

fetch_source() {
  release="$APP_ROOT/releases/$(date +%Y%m%d-%H%M%S)"
  # De root até o fim da função: o Git recusa trabalhar em uma pasta que é de outro usuário.
  install -d -m 755 "$release"
  if [ -n "$tarball" ]; then
    info "Extraindo $(basename "$tarball")."
    tar -xzf "$tarball" -C "$release" --strip-components=1 --no-same-owner
  else
    info "Baixando o código."
    git clone --quiet --depth 1 ${ref:+--branch "$ref"} -- "$repo" "$release"
    git -C "$release" log -1 --format='%h %s' >"$release/REVISION"
    rm -rf "$release/.git"
  fi
  for needed in package.json package-lock.json prisma/schema.prisma deploy/systemd/rota-da-fortuna.service; do
    [ -f "$release/$needed" ] || fail "O código recebido não é deste projeto: falta $needed."
  done
  # Um .env esquecido no pacote valeria mais que nada e confundiria: o de produção é só o de /etc.
  rm -f "$release/.env"
  chown -R "$APP_USER:$APP_USER" "$release"
}

build_release() {
  cd "$release"
  info "Instalando dependências."
  # "--include=dev": o build usa Vite, esbuild e Prisma, que são dependências de desenvolvimento.
  as_app npm ci --include=dev --no-audit --no-fund --loglevel=error
  info "Gerando a versão final."
  # Já inclui o "prisma generate".
  as_app npm run --silent build
  for artifact in apps/server/dist/index.js apps/web/dist/index.html "$PRISMA" scripts/backup.mjs; do
    [ -f "$artifact" ] || fail "O build terminou, mas falta $artifact."
  done
  # Sai o que só servia ao build. O Prisma fica: ele aplica as migrações ao iniciar.
  as_app npm prune --omit=dev --no-audit --no-fund --loglevel=error
  # A partir daqui ninguém altera a versão, nem o próprio jogo.
  chown -R "root:$APP_USER" "$release"
  chmod -R u=rwX,g=rX,o= "$release"
  # Com as permissões finais. O driver do banco é próprio de cada sistema: melhor descobrir agora.
  as_app node -e 'new (require("better-sqlite3"))(":memory:").close()' ||
    fail "O driver do SQLite não funciona aqui. Instale as ferramentas de compilação e repita: sudo apt-get install build-essential python3"
  as_app node "$PRISMA" --version >/dev/null || fail "O Prisma não funciona nesta máquina."
}

state_format() {
  sed -n 's/^export const GAME_STATE_VERSION = \([0-9]*\);.*/\1/p' "$1/packages/shared/src/domain.ts" 2>/dev/null || true
}

# O que a versão nova muda no que está gravado. É o que decide se dá para voltar só trocando o atalho.
inspect_data() {
  previous=$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)
  [ -d "${previous:-/nada}" ] || previous=''
  [ -f "$(database_file)" ] || return 0
  info "Copiando o banco antes de trocar."
  APP_DIR="$release" bash "$release/deploy/scripts/backup.sh"
  saved_copy=$(find "$BACKUP_DIR" -maxdepth 1 -name 'rota-*.db' | sort | tail -n 1)
  # Sai com erro quando há migração por aplicar.
  if ! as_app node "$PRISMA" migrate status >/dev/null 2>&1; then
    has_migrations=yes
    warn "Esta versão muda a estrutura do banco. Para voltar atrás será preciso restaurar a cópia."
  fi
  if [ -n "$previous" ] && [ "$(state_format "$previous")" != "$(state_format "$release")" ]; then
    format_changed=yes
    warn "Esta versão muda o formato das partidas. A antiga se recusará a abrir as que forem jogadas na nova."
  fi
}

install_units() {
  local unit changed=no
  for unit in "$release"/deploy/systemd/*; do
    cmp -s "$unit" "$UNIT_DIR/$(basename "$unit")" && continue
    install -o root -g root -m 644 "$unit" "$UNIT_DIR/"
    changed=yes
  done
  [ "$changed" = no ] || systemctl daemon-reload
}

switch_release() {
  info "Parando a versão antiga. Ela grava o que estiver em andamento antes de sair."
  # "stop" só volta depois de o processo terminar. Um serviço que ainda não existe não é erro.
  systemctl stop "$APP_NAME" 2>/dev/null || true
  if systemctl is-active --quiet "$APP_NAME"; then fail "A versão antiga não parou. Nada foi trocado."; fi
  # O "mv" troca o atalho de uma vez só. Esta função roda dentro de um "if", onde o "set -e" não vale.
  if ! ln -sfn "$release" "$APP_ROOT/current.new" || ! mv -T "$APP_ROOT/current.new" "$APP_ROOT/current"; then
    systemctl start "$APP_NAME" || true
    fail "Não consegui trocar o atalho $APP_ROOT/current. A versão antiga foi religada."
  fi
  systemctl reset-failed "$APP_NAME" 2>/dev/null || true
  info "Iniciando a versão nova."
  systemctl start "$APP_NAME" && wait_for_health 30
}

explain_rollback() {
  journalctl -u "$APP_NAME" -n 40 --no-pager >&2 || true
  warn "A versão nova não respondeu em 30 segundos. As últimas linhas do log estão acima."
  if [ -z "$previous" ]; then
    warn "É a primeira publicação: corrija o problema e rode o deploy.sh de novo."
    return
  fi
  {
    printf '\nPara voltar à versão anterior:\n'
    printf '  sudo systemctl stop %s\n' "$APP_NAME"
    printf '  sudo ln -sfn %s %s/current\n' "$previous" "$APP_ROOT"
    if [ "$has_migrations" = yes ]; then
      printf '  sudo bash %s/deploy/scripts/restore-backup.sh %s --confirm\n' "$previous" "$saved_copy"
      printf '\nA restauração é necessária: a estrutura do banco mudou. Ela já inicia o jogo.\n'
    else
      # Depois de cinco quedas seguidas, o systemd recusa novos inícios até ser zerado.
      printf '  sudo systemctl reset-failed %s\n' "$APP_NAME"
      printf '  sudo systemctl start %s\n' "$APP_NAME"
    fi
    if [ "$format_changed" = yes ]; then
      printf '\nO formato das partidas também mudou. As jogadas na versão nova só abrirão quando ela voltar,\n'
      printf 'ou se você restaurar a cópia: %s\n' "$saved_copy"
    fi
  } >&2
}

remove_old_releases() {
  local old
  find "$APP_ROOT/releases" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n "+$((KEEP_RELEASES + 1))" |
    while read -r old; do
      # A que está no ar e a que serve para voltar atrás nunca saem.
      if [ "$old" = "$release" ] || [ "$old" = "$previous" ]; then continue; fi
      info "Removendo a versão antiga $(basename "$old")."
      rm -rf "$old"
    done
}

main() {
  while [ $# -gt 0 ]; do
    case $1 in
      -h | --help) show_help && exit 0 ;;
      --tarball) tarball=${2:?"Falta o caminho do pacote."} && shift ;;
      --repo) repo=${2:?"Falta o endereço do repositório."} && shift ;;
      --ref) ref=${2:?"Falta o ramo ou a tag."} && shift ;;
      *) fail "Opção desconhecida: $1. Veja --help." ;;
    esac
    shift
  done
  if [ -n "$tarball" ] && [ -n "$repo" ]; then fail "Use --tarball ou --repo, não os dois."; fi
  if [ -z "$tarball$repo" ]; then fail "Informe --tarball ou --repo. Veja --help."; fi
  if [ -n "$tarball" ]; then
    [ -f "$tarball" ] || fail "Não encontrei $tarball."
    tarball=$(readlink -f "$tarball")
  fi
  case $KEEP_RELEASES in '' | *[!0-9]* | 0) fail "KEEP_RELEASES precisa ser 1 ou mais." ;; esac
  need_root
  for program in node npm git curl jq tar flock; do need_command "$program"; done
  id "$APP_USER" >/dev/null 2>&1 || fail "Falta o usuário $APP_USER. Rode o setup-vps.sh primeiro."
  exec 9>"${LOCK_FILE:-/run/lock/rota-da-fortuna-deploy.lock}"
  flock -n 9 || fail "Já há uma publicação em andamento."

  check_environment
  # Se parar antes da troca, o site nem percebe: a versão antiga continua no ar.
  trap '[ $? -eq 0 ] || { rm -rf "$release"; warn "A publicação parou antes da troca. O que estava no ar continua no ar."; }' EXIT
  fetch_source
  build_release
  inspect_data
  install_units
  trap - EXIT

  if ! switch_release; then
    explain_rollback
    exit 1
  fi
  systemctl enable "$APP_NAME" >/dev/null 2>&1
  systemctl enable --now rota-backup.timer rota-healthcheck.timer >/dev/null 2>&1
  remove_old_releases
  ok "No ar: $(basename "$release")${previous:+ (antes: $(basename "$previous"))}."
  [ -s "$DOMAIN_FILE" ] || info "Falta o HTTPS: sudo bash $APP_ROOT/current/deploy/scripts/enable-https.sh SEU-NOME.duckdns.org --agree-tos"
}

# Em função e com "exit" na mesma linha: o Bash lê o script aos poucos, e ele pode ser trocado durante a execução.
main "$@"; exit
