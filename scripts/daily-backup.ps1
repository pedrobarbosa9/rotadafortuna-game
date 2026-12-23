<#
.SYNOPSIS
Copia o banco do jogo e apaga as cópias antes que completem 7 dias. Feito para o Agendador de Tarefas.

.DESCRIPTION
Usa "npm run db:backup", que funciona com o jogo ligado e confere cada cópia. As antigas só são apagadas depois que
a de hoje deu certo: se o backup estiver falhando, as últimas boas ficam guardadas.

Só mexe em data\backups, e só em arquivos com o nome que o próprio jogo dá às cópias. O resultado de cada vez vai
para data\backups\backup.log.

A página promete apagar tudo em 30 dias, e o prazo do banco se soma ao das cópias. Com cópias de 7 dias, ponha
ROOM_RETENTION_DAYS=23 no arquivo .env.

Como agendar: docs/LOCAL_NETWORK.md, "Backup diário no Windows".

.PARAMETER KeepDays
Quantos dias, no máximo, guardar cada cópia. Pelo menos 2.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\daily-backup.ps1
#>
[CmdletBinding()]
param([ValidateRange(2, 30)][int]$KeepDays = 7)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$log = Join-Path $root 'data\backups\backup.log'
$maxLogLines = 400

function Write-Record([string]$Text) {
    $folder = Split-Path -Parent $log
    if (-not (Test-Path $folder)) { New-Item -ItemType Directory -Path $folder | Out-Null }
    $lines = @()
    if (Test-Path $log) { $lines = @(Get-Content -LiteralPath $log -Encoding UTF8 -Tail ($maxLogLines - 1)) }
    $lines += '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $Text
    Set-Content -LiteralPath $log -Value $lines -Encoding UTF8
    Write-Output $Text
}

Push-Location $root
try {
    # O npm escreve avisos na saída de erro. No PowerShell 5.1 isso viraria uma exceção mesmo com tudo certo.
    $ErrorActionPreference = 'Continue'
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $output = (& npm.cmd run --silent db:backup 2>&1 | ForEach-Object { "$_".Trim() } | Where-Object { $_ }) -join ' '
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) {
        Write-Record "FALHOU: $output Nenhuma cópia antiga foi apagada."
        exit 1
    }

    # A pasta das cópias fica ao lado do banco, que o .env pode ter mudado de lugar. O script diz onde gravou.
    $target = & node -e "import('./scripts/common.mjs').then(({ DATABASE }) => console.log(require('node:path').join(require('node:path').dirname(DATABASE), 'backups')))"
    # Isto roda uma vez por dia, com algum atraso possível. Sai agora a cópia que passaria do prazo antes da próxima vez:
    # por isso um dia e meia hora a menos, como no deploy/scripts/backup.sh.
    $limit = (Get-Date).AddMinutes(1470 - $KeepDays * 1440)
    $old = @(Get-ChildItem -LiteralPath $target -File |
        Where-Object { $_.Name -match '^rota-(antes-da-restauracao-)?\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.db(-wal)?$' -and $_.LastWriteTime -lt $limit })
    $old | Remove-Item -Force -Confirm:$false
    Write-Record "$output Cópias antigas apagadas: $($old.Count)."
}
catch {
    Write-Record "FALHOU: $($_.Exception.Message)"
    exit 1
}
finally {
    Pop-Location
}
