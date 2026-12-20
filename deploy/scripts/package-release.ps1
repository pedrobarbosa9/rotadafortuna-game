<#
.SYNOPSIS
Cria o pacote do jogo para enviar à VPS, a partir do último commit.

.DESCRIPTION
O pacote sai do Git, e não da pasta: node_modules, .env, bancos e tudo o que o .gitignore exclui nunca
entram. Por isso o que não foi commitado também fica de fora, e o script avisa.

.EXAMPLE
powershell -ExecutionPolicy Bypass -File deploy\scripts\package-release.ps1

.EXAMPLE
powershell -ExecutionPolicy Bypass -File deploy\scripts\package-release.ps1 -Ref main -Output C:\Temp
#>
[CmdletBinding()]
param(
    [string]$Ref = 'HEAD',
    [string]$Output = ''
)
$ErrorActionPreference = 'Stop'

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Falta o Git. Instale em https://git-scm.com.' }
$root = (& git -C $PSScriptRoot rev-parse --show-toplevel)
if ($LASTEXITCODE -ne 0) { throw 'Esta pasta não está em um repositório Git.' }
if (-not $Output) { $Output = $root }
$Output = (Resolve-Path -LiteralPath $Output).Path

$commit = (& git -C $root rev-parse --verify --short "$Ref^{commit}")
if ($LASTEXITCODE -ne 0) { throw "Não encontrei `"$Ref`" no Git." }
if (& git -C $root status --porcelain) { Write-Warning 'Há mudanças sem commit. Elas NÃO entram no pacote.' }

# Nada disso deveria estar no Git. Se estiver, é melhor parar aqui do que na VPS.
$forbidden = & git -C $root ls-tree -r --name-only $commit |
    Where-Object { $_ -match '(^|/)(\.env|node_modules/.*|.*\.(db|sqlite3?|pem|key))$' }
if ($forbidden) { throw "O commit tem arquivos que não podem ser publicados: $($forbidden -join ', ')" }

$file = Join-Path $Output ('rota-da-fortuna-{0}-{1}.tar.gz' -f (Get-Date -Format 'yyyyMMdd-HHmmss'), $commit)
# Fins de linha como no Git (LF): com CRLF, os scripts não rodariam no Linux. Os testes de navegador não
# são usados no servidor. O "-o" evita o pipe do PowerShell, que estragaria um arquivo binário.
& git -C $root -c core.autocrlf=false -c core.eol=lf archive --format=tar.gz --prefix=rota-da-fortuna/ -o $file $commit -- . ':(exclude)e2e'
if ($LASTEXITCODE -ne 0) { throw 'O Git não conseguiu criar o pacote.' }

$size = [math]::Round((Get-Item -LiteralPath $file).Length / 1KB)
Write-Output "Pacote: $file ($size KB, commit $commit)"
Write-Output "Envie com: scp `"$file`" USUARIO@IP_DA_VPS:"
