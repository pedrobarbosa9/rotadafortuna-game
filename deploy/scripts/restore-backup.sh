#!/usr/bin/env bash
# Volta o banco para uma cópia de segurança. O jogo para durante a troca.
#
# Uso: sudo restore-backup.sh CAMINHO/DA/COPIA.db --confirm
#
# O que acontece, nesta ordem:
#   1. confere se a cópia está íntegra e é mesmo deste jogo;
#   2. para o jogo;
#   3. guarda o banco atual ao lado, como rota.db.antes-restauracao-AAAAMMDD-HHMMSS;
#   4. põe a cópia no lugar e inicia o jogo.
#
# Tudo o que foi jogado depois da cópia deixa de valer: quem estava em uma partida a reencontra no ponto
# em que ela estava naquele momento. Sem --confirm, nada é alterado.
#
# Cópias disponíveis: sudo ls -lh /var/backups/rota-da-fortuna
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

source_file='' confirmed=no
for argument in "$@"; do
  case $argument in
    -h | --help) show_help && exit 0 ;;
    --confirm) confirmed=yes ;;
    -*) fail "Opção desconhecida: $argument. Veja --help." ;;
    *)
      [ -z "$source_file" ] || fail "Informe uma cópia só."
      source_file=$argument
      ;;
  esac
done
[ -n "$source_file" ] || fail "Informe o caminho da cópia. Veja --help."
need_root
[ -f "$source_file" ] || fail "Não encontrei $source_file."
source_file=$(readlink -f "$source_file")
database=$(database_file)
[ "$source_file" != "$(readlink -f "$database" || true)" ] || fail "Esse é o banco em uso, e não uma cópia."

# A conferência trabalha em uma cópia, para nunca tocar no arquivo que se quer preservar.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
chown "$APP_USER:$APP_USER" "$work"
install -o "$APP_USER" -g "$APP_USER" -m 600 "$source_file" "$work/copia.db"
cd "$APP_ROOT/current"
as_app node -e '
  const db = new (require("better-sqlite3"))(process.argv[1], { readonly: true });
  const state = db.pragma("integrity_check", { simple: true });
  if (state !== "ok") throw new Error("a cópia está danificada: " + state);
  const { total } = db.prepare("SELECT COUNT(*) AS total FROM Room").get();
  console.log("→ Cópia íntegra, com " + total + " sala(s).");
' "$work/copia.db" || fail "Essa cópia não pode ser usada. Nada foi alterado."

if [ "$confirmed" != yes ]; then
  warn "Nada foi alterado. Para restaurar de verdade, repita com --confirm."
  exit 1
fi

info "Parando o jogo."
systemctl stop "$APP_NAME"
kept=''
if [ -f "$database" ]; then
  kept="$database.antes-restauracao-$(date +%Y%m%d-%H%M%S)"
  mv "$database" "$kept"
  # Só existe se o jogo não saiu direito. Tem as últimas jogadas do banco guardado, que o procura por este nome.
  if [ -f "$database-wal" ]; then mv "$database-wal" "$kept-wal"; fi
fi
# Restos de gravação do banco anterior corromperiam o restaurado.
rm -f "$database-journal" "$database-wal" "$database-shm"
install -o "$APP_USER" -g "$APP_USER" -m 600 "$work/copia.db" "$database"

info "Iniciando o jogo."
# Se ele vinha caindo, o systemd recusaria um novo início.
systemctl reset-failed "$APP_NAME" 2>/dev/null || true
if systemctl start "$APP_NAME" && wait_for_health 30; then
  ok "Banco restaurado. O anterior ficou em ${kept:-(não havia)} e some sozinho no prazo das cópias."
  exit 0
fi
journalctl -u "$APP_NAME" -n 30 --no-pager || true
warn "O jogo não respondeu com o banco restaurado. Para voltar ao anterior:"
{
  echo "  sudo systemctl stop $APP_NAME"
  echo "  sudo rm -f $database-wal $database-shm"
  echo "  sudo mv ${kept:-?} $database"
  if [ -n "$kept" ] && [ -f "$kept-wal" ]; then echo "  sudo mv $kept-wal $database-wal"; fi
  echo "  sudo systemctl start $APP_NAME"
} >&2
exit 1
