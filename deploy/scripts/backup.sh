#!/usr/bin/env bash
# Copia o banco com o jogo no ar, confere a cópia e apaga as antigas.
#
# Uso: backup.sh [--help]
#
# Roda todo dia pelo rota-backup.timer. À mão: sudo systemctl start rota-backup
#
# As cópias ficam em /var/backups/rota-da-fortuna/rota-AAAAMMDD-HHMMSS.db, legíveis só pelo usuário
# "rota". Nenhuma passa de BACKUP_RETENTION_DAYS dias (padrão 7): a página promete que apelidos e partidas
# somem em 30, e o banco já os guarda por 23. O mesmo vale para os bancos que o restore-backup.sh deixa de
# lado. Se a cópia nova falhar, as antigas ficam: podem ser as últimas que você tem.
#
# Elas estão no mesmo disco do banco: copie-as de vez em quando para outro lugar.
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

case ${1:-} in
  '') ;;
  -h | --help) show_help && exit 0 ;;
  *) fail "Opção desconhecida: $1. Veja --help." ;;
esac

# Falhou em qualquer ponto: registra e avisa. Sem cópia, um disco estragado leva tudo.
on_exit() {
  local code=$?
  [ "$code" -eq 0 ] && return
  warn "A cópia de segurança falhou (código $code)."
  send_alert "A cópia de segurança do banco falhou. Veja: journalctl -u rota-backup -n 50"
}
trap on_exit EXIT

app_dir=${APP_DIR:-$APP_ROOT/current}
database=$(database_file)
[ -f "$database" ] || fail "Não há banco em $database. O jogo já foi iniciado alguma vez?"
[ -d "$BACKUP_DIR" ] || fail "A pasta $BACKUP_DIR não existe. Rode o setup-vps.sh."

# Espaço para a cópia e uma folga, para o backup nunca ser o que enche o disco e derruba o jogo.
size_mb=$(($(stat -c %s "$database") / 1048576 + 1))
free=$(free_mb "$BACKUP_DIR")
[ "$free" -ge $((size_mb + 200)) ] || fail "Espaço insuficiente: $free MB livres para copiar $size_mb MB."

# O script do projeto usa o backup do próprio SQLite, confere a integridade e só então dá o nome final.
target="$BACKUP_DIR/rota-$(date +%Y%m%d-%H%M%S).db"
cd "$app_dir"
as_app node scripts/backup.mjs "$target"
chmod 600 "$target"

days=$(setting BACKUP_RETENTION_DAYS 7)
case $days in
  *[!0-9]* | 0 | 1) fail "BACKUP_RETENTION_DAYS precisa ser um número de dias, 2 ou mais." ;;
esac
# Isto roda uma vez por dia, com alguns minutos de variação. Sai agora a cópia que passaria do prazo antes da
# próxima vez: por isso um dia e meia hora a menos.
max_minutes=$((days * 1440 - 1470))
removed=$(
  {
    find "$BACKUP_DIR" -maxdepth 1 -type f -name 'rota-*.db' -mmin "+$max_minutes" -print -delete
    find "$(dirname "$database")" -maxdepth 1 -type f -name '*.antes-restauracao-*' -mmin "+$max_minutes" -print -delete
  } | wc -l
)
ok "Cópia em $target. Antigas apagadas: $removed. Guardadas: $(find "$BACKUP_DIR" -maxdepth 1 -name 'rota-*.db' | wc -l)."
