#Requires -Version 7.0
<#
.SYNOPSIS
    Builds a localhost-only, offline-only copy of Policy Analyzer from its public source.
.DESCRIPTION
    Run on a machine with internet access, Git and Node.js 22+. No tenant data is needed here.
    1. Downloads the source at one pinned, reviewed commit.
    2. Restricts the app's Content-Security-Policy so the browser may only connect to
       the local machine. Live tenant sign-in and GitHub template import stop working.
    3. Builds static files and copies in the start and report scripts.
    The output folder needs only PowerShell 7 to run, and can be copied to another machine.
    Policy Analyzer is by Jon Hope: https://github.com/Jhope188/ca-policy-analyzer
#>
param(
    [string]$Destination = (Join-Path $PWD 'PolicyAnalyzer-Local'),
    [string]$Commit = 'f6e4ef09db5462d58492bfcdf65091315d894ff9'
)
$ErrorActionPreference = 'Stop'
$env:NEXT_TELEMETRY_DISABLED = '1'
Remove-Item Env:GITHUB_PAGES -ErrorAction SilentlyContinue

function Invoke-Native([string]$Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe $($Arguments -join ' ') failed ($LASTEXITCODE)" }
}

if (Test-Path $Destination) { throw "$Destination already exists. Choose another -Destination or remove it." }
foreach ($tool in 'git', 'node', 'npm') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is required to build." }
}

$work = Join-Path ([IO.Path]::GetTempPath()) "ca-policy-analyzer-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory $work | Out-Null
Push-Location $work
try {
    Invoke-Native git @('init', '-q')
    Invoke-Native git @('fetch', '-q', '--depth', '1', 'https://github.com/Jhope188/ca-policy-analyzer', $Commit)
    Invoke-Native git @('checkout', '-q', 'FETCH_HEAD')

    $layout = Join-Path $work 'src/app/layout.tsx'
    $text = [IO.File]::ReadAllText($layout)
    $pattern = '"connect-src ''self''[^"]*"'
    if ([regex]::Matches($text, $pattern).Count -ne 1) { throw 'Security policy not found where expected. Review this commit before building.' }
    [IO.File]::WriteAllText($layout, [regex]::Replace($text, $pattern, '"connect-src ''self''"'))

    Invoke-Native npm @('ci', '--no-audit', '--no-fund')
    Invoke-Native npm @('run', 'build')

    $html = [IO.File]::ReadAllText((Join-Path $work 'out/index.html'))
    if ($html -notmatch 'connect-src &#x27;self&#x27;;' -and $html -notmatch "connect-src 'self';") {
        throw 'The built page does not contain the restricted security policy.'
    }

    New-Item -ItemType Directory $Destination | Out-Null
    Copy-Item (Join-Path $work 'out') (Join-Path $Destination 'app') -Recurse
    Copy-Item (Join-Path $work 'public/ca-offline-export.ps1') $Destination
    foreach ($file in 'Start-PolicyAnalyzer.ps1', 'Get-ManagedPolicyReport.ps1') {
        Copy-Item (Join-Path $PSScriptRoot $file) $Destination
    }
}
finally {
    Pop-Location
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host "`nBuilt: $Destination`nRun:   pwsh -File `"$(Join-Path $Destination 'Start-PolicyAnalyzer.ps1')`""
