#Requires -Version 7.0
# Runs the export and a full unattended review against a stand-in for Microsoft Graph.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$env:PSModulePath = (Join-Path $PSScriptRoot 'stub') + [IO.Path]::PathSeparator + $env:PSModulePath
$folder = Join-Path ([IO.Path]::GetTempPath()) "ca-test-$([guid]::NewGuid().ToString('N'))"
function Assert($Condition, $Message) { if (-not $Condition) { throw "FAILED: $Message" }; Write-Host "ok  $Message" }
try {
    foreach ($file in Get-ChildItem $root -Recurse -Filter *.ps1) {
        $errors = $null
        [void][Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$null, [ref]$errors)
        Assert (-not $errors) "$($file.Name) has no syntax errors"
    }
    $review = Join-Path $root 'agent/Invoke-Review.ps1'
    $id = 'a0000000-0000-4000-8000-000000000001'
    pwsh -NoProfile -File $review -Folder $folder -EmergencyAccessId $id | Out-Null
    Assert ($LASTEXITCODE -eq 2) 'the first review reports findings'
    $export = Get-Content (Get-ChildItem $folder -Filter 'conditional-access-export-*.json').FullName -Raw | ConvertFrom-Json -AsHashtable
    $sample = Get-Content (Join-Path $PSScriptRoot 'sample-export.json') -Raw | ConvertFrom-Json -AsHashtable
    Assert ($export.policies.Count -eq $sample.policies.Count) 'every page of policies is exported'
    Assert ($export.names['b0000000-0000-4000-8000-000000000009'].missing) 'a deleted group is marked as missing'
    Assert ($export.names['c0000000-0000-4000-8000-000000000001'].name -eq 'Payroll') 'resource names are found'
    Start-Sleep 1
    pwsh -NoProfile -File $review -Folder $folder -EmergencyAccessId $id | Out-Null
    Assert ($LASTEXITCODE -eq 0) 'a second review with no change raises no alert'
    Assert (@(Get-ChildItem $folder -Filter 'review-*.pptx').Count -eq 2) 'each review saves a deck'
    $agent = Get-Content (Get-ChildItem $folder -Filter 'review-*.json' | Select-Object -Last 1).FullName -Raw
    Assert ($agent -notmatch 'Payroll|Emergency access 1|Service accounts') 'the agent file hides names'
    Write-Host 'All script checks passed.'
} finally { Remove-Item $folder -Recurse -Force -ErrorAction SilentlyContinue }
