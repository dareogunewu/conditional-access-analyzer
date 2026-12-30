#Requires -Version 7.0
#Requires -Modules Microsoft.Graph.Authentication
<#
.SYNOPSIS
    Saves your Conditional Access policies to a JSON file for Conditional Access Analyzer.
.DESCRIPTION
    Signs in to Microsoft Graph and sends GET requests only. It cannot change your tenant:
    it asks for read permissions, and this file contains no other request method.

    Permissions (delegated, or application for unattended runs):
      Policy.Read.All       Policies and named locations
      Application.Read.All  Resource names            (not requested with -SkipNames)
      Directory.Read.All    User, group and role names (not requested with -SkipNames)

    The file describes your security setup. Store it as confidential.
.EXAMPLE
    ./Export-ConditionalAccess.ps1
.EXAMPLE
    ./Export-ConditionalAccess.ps1 -TenantId contoso.onmicrosoft.com -SkipNames
.EXAMPLE
    ./Export-ConditionalAccess.ps1 -TenantId <id> -ClientId <id> -CertificateThumbprint <thumbprint>
#>
[CmdletBinding()]
param(
    [string]$Path = './conditional-access-export.json',
    [string]$TenantId,
    # Unattended sign-in with a certificate, for scheduled runs. Needs -TenantId.
    [string]$ClientId,
    [string]$CertificateThumbprint,
    # Unattended sign-in with an Azure managed identity.
    [switch]$ManagedIdentity,
    # Keep IDs instead of looking up names. Deleted objects can't be detected.
    [switch]$SkipNames,
    # Replace an existing file.
    [switch]$Force
)
$ErrorActionPreference = 'Stop'
$graph = 'https://graph.microsoft.com'

function Get-Graph([string]$Uri) {
    Invoke-MgGraphRequest -Method GET -Uri $Uri -Headers @{ Prefer = 'include-unknown-enum-members' } -OutputType Hashtable
}
function Get-GraphList([string]$Uri) {
    while ($Uri) {
        $page = Get-Graph $Uri
        $page['value']
        $Uri = $page['@odata.nextLink']
    }
}
# Returns a name, or marks the ID as missing only when Graph says it doesn't exist.
function Resolve-Name([string]$Uri, [string]$Type) {
    try {
        $found = Get-Graph $Uri
        if ($found.ContainsKey('value')) { $found = $found['value'] | Select-Object -First 1 }
        if ($found) { return @{ name = $found['displayName']; type = $Type } }
        return @{ missing = $true }
    } catch {
        if ("$($_.Exception.Response.StatusCode)" -eq 'NotFound' -or "$_" -match 'Request_ResourceNotFound') { return @{ missing = $true } }
        Write-Warning "Could not read the name of $Type $Uri"
        return $null
    }
}

$full = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)
if ((Test-Path -LiteralPath $full) -and -not $Force) { throw "$full already exists. Use -Force to replace it, or choose another -Path." }

$connect = @{ NoWelcome = $true; ContextScope = 'Process' }
if ($ManagedIdentity) { $connect.Identity = $true }
else {
    if ($TenantId) { $connect.TenantId = $TenantId }
    if ($ClientId -and $CertificateThumbprint -and $TenantId) { $connect.ClientId = $ClientId; $connect.CertificateThumbprint = $CertificateThumbprint }
    elseif ($ClientId -or $CertificateThumbprint) { throw 'Unattended sign-in needs -TenantId, -ClientId and -CertificateThumbprint together.' }
    else { $connect.Scopes = @('Policy.Read.All') + $(if (-not $SkipNames) { 'Application.Read.All', 'Directory.Read.All' }) }
}
Connect-MgGraph @connect
try {
    $context = Get-MgContext
    $write = @($context.Scopes) -match '^(Policy|Directory|Application|User|Group|RoleManagement)\.ReadWrite'
    if ($write) { Write-Warning "This sign-in also holds write permissions that the export doesn't need: $($write -join ', ')" }
    Write-Host "Signed in to tenant $($context.TenantId)"

    # The beta endpoint includes newer conditions, such as agent risk.
    $policies = @(Get-GraphList "$graph/beta/identity/conditionalAccess/policies")
    if (-not $policies) { throw 'No Conditional Access policies were returned.' }
    $locations = @(Get-GraphList "$graph/v1.0/identity/conditionalAccess/namedLocations" |
            ForEach-Object { @{ id = $_['id']; displayName = $_['displayName']; isTrusted = [bool]$_['isTrusted'] } })
    Write-Host "Read $($policies.Count) policies and $($locations.Count) named locations"

    $names = @{}
    if (-not $SkipNames) {
        $guid = '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        $wanted = @{}
        foreach ($policy in $policies) {
            $users = $policy['conditions']['users']; $apps = $policy['conditions']['applications']
            foreach ($field in 'includeUsers', 'excludeUsers', 'includeGroups', 'excludeGroups', 'includeRoles', 'excludeRoles') {
                if ($users) { foreach ($id in $users[$field]) { if ($id -match $guid) { $wanted[$id] = $field -replace '^(include|exclude)|s$' } } }
            }
            foreach ($field in 'includeApplications', 'excludeApplications') {
                if ($apps) { foreach ($id in $apps[$field]) { if ($id -match $guid) { $wanted[$id] = 'Application' } } }
            }
        }
        $done = 0
        foreach ($id in $wanted.Keys) {
            $done++
            Write-Progress -Activity 'Looking up names' -Status "$done of $($wanted.Count)" -PercentComplete (100 * $done / $wanted.Count)
            $type = $wanted[$id].ToLowerInvariant()
            $uri = switch ($type) {
                'application' { "$graph/v1.0/servicePrincipals?`$filter=appId eq '$id'&`$select=displayName" }
                'role' { "$graph/v1.0/directoryRoleTemplates/$id" }
                default { "$graph/v1.0/${type}s/${id}?`$select=displayName" }
            }
            $name = Resolve-Name $uri $type
            if ($name) { $names[$id] = $name }
        }
        Write-Progress -Activity 'Looking up names' -Completed
    }

    $export = [ordered]@{
        schema = 'conditional-access-export/1'; exportedAt = (Get-Date).ToUniversalTime().ToString('o'); tenantId = $context.TenantId
        policies = $policies; namedLocations = $locations; names = $names
    }
    [IO.File]::WriteAllText($full, (ConvertTo-Json -InputObject $export -Depth 30))
    Write-Host "Saved $full`nThis file is confidential. Open it with ConditionalAccessAnalyzer.html."
} finally {
    Disconnect-MgGraph | Out-Null
}
