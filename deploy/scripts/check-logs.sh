#!/usr/bin/env bash
# Mostra o log do jogo, filtrado e legível.
#
# Uso: sudo check-logs.sh [opções]
#
#   --errors          só erros
#   --area NOME       só uma área: "erro interno", "saúde", "partida ilegível", "relógio"...
#   --minutes N       dos últimos N minutos (padrão: 60)
#   --follow          continua mostrando o que chegar (Ctrl+C para sair)
#   --detail          inclui a pilha completa de cada erro
#   --raw             sem filtro nem formato, com as linhas da migração do banco
#
# Exemplos:
#   sudo check-logs.sh --errors --minutes 1440
#   sudo check-logs.sh --area "erro interno" --detail
#
# A sala aparece pelo número interno, e não pelo código que serve de convite.
set -euo pipefail
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

level='' area='' minutes=60 detail=false raw=no follow=()
while [ $# -gt 0 ]; do
  case $1 in
    -h | --help) show_help && exit 0 ;;
    --errors) level=error ;;
    --area) area=${2:?"Falta o nome da área."} && shift ;;
    --minutes) minutes=${2:?"Falta o número de minutos."} && shift ;;
    --follow) follow=(--follow) ;;
    --detail) detail=true ;;
    --raw) raw=yes ;;
    *) fail "Opção desconhecida: $1. Veja --help." ;;
  esac
  shift
done
case $minutes in '' | *[!0-9]*) fail "--minutes precisa de um número inteiro." ;; esac
need_command jq

read_log() { journalctl -u "$APP_NAME" --since "-${minutes}min" -o cat --no-pager ${follow[@]+"${follow[@]}"}; }
if [ "$raw" = yes ]; then
  read_log
  exit 0
fi
read_log | jq -R -r --unbuffered --arg level "$level" --arg area "$area" --argjson detail "$detail" '
  fromjson? | objects
  | select($level == "" or .level == $level)
  | select($area == "" or .area == $area)
  | [.time, (if .level == "error" then "ERRO" else "ok" end), "[\(.area)]",
     (if .room then "sala \(.room)" else empty end), (.event // empty), .message]
    + (if $detail and .detail then ["\n" + .detail] else [] end)
  | join(" ")'
