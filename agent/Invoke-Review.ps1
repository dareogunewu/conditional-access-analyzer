#Requires -Version 7.0
<#
.SYNOPSIS
    One unattended review: export, analyze, compare with the last run, and save the results.
.DESCRIPTION
    Run it from Task Scheduler, cron or a private pipeline. It never changes the tenant.
    Exit codes: 0 nothing new at the chosen level, 2 new findings to review, 1 something failed.
.EXAMPLE
    ./agent/Invoke-Review.ps1 -Folder D:\ca-review -EmergencyAccessId <id> -TenantId <id> -ClientId <id> -CertificateThumbprint <thumbprint>
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Folder,
    [string[]]$EmergencyAccessId = @(),
    [string]$TenantId, [string]$ClientId, [string]$CertificateThumbprint, [switch]$ManagedIdentity,
    [ValidateSet('High', 'Medium', 'Low')][string]$AlertOn = 'High',
    # Older exports and results are deleted. The last two are always kept.
    [ValidateRange(1, 3650)][int]$KeepDays = 90
)
$ErrorActionPreference = 'Stop'
try {
    New-Item -ItemType Directory -Force $Folder | Out-Null
    $previous = Get-ChildItem $Folder -Filter 'conditional-access-export-*.json' | Sort-Object Name | Select-Object -Last 1
    $stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
    $file = Join-Path $Folder "conditional-access-export-$stamp.json"

    $sign = @{ Path = $file }
    foreach ($name in 'TenantId', 'ClientId', 'CertificateThumbprint') { if ($PSBoundParameters[$name]) { $sign[$name] = $PSBoundParameters[$name] } }
    if ($ManagedIdentity) { $sign.ManagedIdentity = $true }
    & (Join-Path $PSScriptRoot '../Export-ConditionalAccess.ps1') @sign

    # Files for people keep real names. The JSON for the agent hides them.
    $cli = Join-Path $PSScriptRoot 'cli.js'
    $common = @($file, '--emergency', ($EmergencyAccessId -join ','))
    node $cli @common --show-names --pptx (Join-Path $Folder "review-$stamp.pptx") --csv (Join-Path $Folder "review-$stamp.csv") | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'The analysis failed.' }
    $compare = if ($previous) { @('--compare', $previous.FullName) } else { @() }
    $json = node $cli @common @compare --fail-on $AlertOn
    $code = $LASTEXITCODE
    if ($code -notin 0, 2) { throw 'The analysis failed.' }
    $json | Set-Content (Join-Path $Folder "review-$stamp.json")

    $limit = (Get-Date).AddDays(-$KeepDays)
    foreach ($pattern in 'conditional-access-export-*.json', 'review-*.json', 'review-*.pptx', 'review-*.csv') {
        Get-ChildItem $Folder -Filter $pattern | Sort-Object Name -Descending | Select-Object -Skip 2 | Where-Object LastWriteTime -LT $limit | Remove-Item
    }
    Write-Host ($code -eq 2 ? "New findings at $AlertOn or above. Review $Folder" : 'No new findings at the chosen level.')
    exit $code
} catch { Write-Error $_ -ErrorAction Continue; exit 1 }
