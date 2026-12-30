#Requires -Version 7.0
# Offline checks. Uses made-up policies only.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
function Assert($Condition, $Message) { if (-not $Condition) { throw "FAILED: $Message" }; Write-Host "ok  $Message" }

foreach ($file in Get-ChildItem $root -Recurse -Filter *.ps1) {
    $errors = $null
    [void][Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$null, [ref]$errors)
    Assert (-not $errors) "$($file.Name) has no syntax errors"
}

$report = Join-Path $root 'scripts/Get-ManagedPolicyReport.ps1'
$sample = Join-Path $PSScriptRoot 'sample-export.json'
$emergency = '11111111-1111-4111-8111-111111111111'
$rows = @(& $report -Path $sample -EmergencyAccessId $emergency -AsOf '2026-12-30')
$legacy, $mfa, $device, $template = $rows

Assert ($rows.Count -eq 4) 'custom policies without a template are left out'
Assert ($legacy.EarliestAutoEnable -eq '2026-10-31' -and $legacy.NextStep -like 'Decide now*') 'an overdue report-only policy is flagged'
Assert ($legacy.PossibleOverlap -like '*Contoso - Block legacy auth*') 'a matching custom policy is listed as overlap'
Assert ($mfa.EmergencyAccessExcluded -eq 'NO' -and $mfa.NextStep -like 'Exclude*') 'a missing emergency access exclusion comes first'
Assert ($device.NextStep -like 'Confirm an enabled*' -and -not $device.EarliestAutoEnable) 'a policy that is off has no auto-enable date'
Assert ($template.Kind -eq 'Check') 'a template-based policy is not called Microsoft-managed'
Assert ((@(& $report -Path $sample)[0]).EmergencyAccessExcluded -eq 'Not checked') 'no emergency IDs gives "Not checked"'
Write-Host 'All checks passed.'
