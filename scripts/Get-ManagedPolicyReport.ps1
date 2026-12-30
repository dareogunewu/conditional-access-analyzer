#Requires -Version 7.0
<#
.SYNOPSIS
    Lists Microsoft-managed Conditional Access policies found in an offline export.
.DESCRIPTION
    Reads ca-offline-export.json from disk. Makes no network calls and changes nothing.
    Returns one object per policy, so results can be piped to Format-List or Export-Csv.

    Managed: the name starts with "Microsoft-managed:", as Microsoft documents.
    Check:   the policy has a template ID but no such name. It may be a Baseline security
             mode policy, or one your team made from a template. Confirm it in the
             "Created by" column of the Microsoft Entra admin center.

    EarliestAutoEnable is the creation date plus 30 days, and is an estimate. Microsoft can
    enable a policy sooner. Message center and the policy details have the real date.
.PARAMETER EmergencyAccessId
    Object IDs of your emergency access accounts, or of the group that holds them.
    The report shows whether every ID listed is excluded directly from each policy.
.EXAMPLE
    ./Get-ManagedPolicyReport.ps1 -Path ./ca-offline-export.json -EmergencyAccessId <id1>,<id2> | Format-List
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Path,
    [string[]]$EmergencyAccessId = @(),
    [datetime]$AsOf = (Get-Date)
)
$ErrorActionPreference = 'Stop'

function Get-Intent($Policy) {
    $c = $Policy.conditions
    $grant = @($Policy.grantControls.builtInControls)
    $block = $grant -contains 'block'
    $mfa = $grant -contains 'mfa' -or $Policy.grantControls.authenticationStrength
    if ($c.agentIdRiskLevels) { return 'Agent risk' }
    if ($c.servicePrincipalRiskLevels) { return 'Service principal risk' }
    if ($c.userRiskLevels) { return 'User risk' }
    if ($c.signInRiskLevels) { return 'Sign-in risk' }
    if ($block -and "$($c.authenticationFlows.transferMethods)" -match 'deviceCodeFlow') { return 'Block device code flow' }
    $clients = @($c.clientAppTypes | Where-Object { $_ })
    if ($block -and $clients -and -not ($clients | Where-Object { $_ -notin 'exchangeActiveSync', 'other' })) { return 'Block legacy authentication' }
    if ($mfa -and $c.users.includeRoles) { return 'MFA for admins' }
    if ($mfa -and $c.users.includeUsers -contains 'All' -and $c.applications.includeApplications -contains 'All') { return 'MFA for all users' }
    return 'Other'
}

$export = Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json
$policies = @($export.conditionalAccessPolicies | Where-Object { $_ })
if (-not $policies) { throw "No conditionalAccessPolicies found in $Path. Use the file written by ca-offline-export.ps1." }

$emptyId = [guid]::Empty.ToString()
$rows = foreach ($policy in $policies) {
    $kind = if ($policy.displayName -match '^\s*Microsoft-managed:') { 'Managed' }
        elseif ($policy.templateId -and $policy.templateId -ne $emptyId) { 'Check' }
        else { 'Custom' }
    [pscustomobject]@{ Policy = $policy; Kind = $kind; Intent = Get-Intent $policy }
}

foreach ($row in $rows | Where-Object Kind -NE 'Custom') {
    $policy = $row.Policy
    $users = $policy.conditions.users
    $excluded = @($users.excludeUsers) + @($users.excludeGroups) | Where-Object { $_ }
    $emergency = if ($row.Intent -in 'Service principal risk', 'Agent risk') { 'Not applicable' }
        elseif (-not $EmergencyAccessId) { 'Not checked' }
        elseif ($EmergencyAccessId | Where-Object { $_ -notin $excluded }) { 'NO' }
        else { 'Yes' }
    $overlap = $rows | Where-Object {
        $_.Policy.id -ne $policy.id -and $row.Intent -ne 'Other' -and $_.Intent -eq $row.Intent
    } | ForEach-Object { "$($_.Policy.displayName) [$($_.Policy.state)]" }

    $enableDate = $null
    if ($row.Kind -eq 'Managed' -and $policy.state -eq 'enabledForReportingButNotEnforced' -and $policy.createdDateTime) {
        $enableDate = ([datetime]$policy.createdDateTime).AddDays(30)
    }
    $next = if ($emergency -eq 'NO') { 'Exclude emergency access accounts' }
        elseif ($row.Kind -eq 'Check') { 'Confirm who created it in "Created by"' }
        elseif ($enableDate -and $enableDate -le $AsOf) { 'Decide now: could be enabled at any time' }
        elseif ($enableDate) { 'Review impact, then choose On or Off' }
        elseif ($policy.state -eq 'disabled') { 'Confirm an enabled policy gives the same protection' }
        else { 'Monitor sign-ins and review exclusions' }

    [pscustomobject]@{
        Name                     = $policy.displayName
        Kind                     = $row.Kind
        State                    = $policy.state
        Intent                   = $row.Intent
        EarliestAutoEnable       = $enableDate ? $enableDate.ToString('yyyy-MM-dd') : $null
        ExcludedUsersAndGroups   = @($excluded).Count
        EmergencyAccessExcluded  = $emergency
        PossibleOverlap          = $overlap -join '; '
        NextStep                 = $next
    }
}
