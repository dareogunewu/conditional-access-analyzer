# Test double. Answers from the sample file and refuses anything except GET.
$sample = Get-Content (Join-Path $PSScriptRoot '../../sample-export.json') -Raw | ConvertFrom-Json -AsHashtable
function Connect-MgGraph { param($Scopes, [switch]$NoWelcome, $ContextScope, $TenantId, $ClientId, $CertificateThumbprint, [switch]$Identity)
    if ($Scopes -match 'Write') { throw 'Write scope requested' } }
function Get-MgContext { [pscustomobject]@{ TenantId = 'test-tenant'; Scopes = @('Policy.Read.All') } }
function Disconnect-MgGraph { }
function Invoke-MgGraphRequest { param($Method, $Uri, $Headers, $OutputType)
    if ($Method -ne 'GET') { throw "Method $Method is not allowed" }
    if ($Uri -match 'conditionalAccess/policies$') { return @{ value = $sample.policies[0..4]; '@odata.nextLink' = 'https://graph.microsoft.com/page2' } }
    if ($Uri -match 'page2$') { return @{ value = $sample.policies[5..99] } }
    if ($Uri -match 'namedLocations') { return @{ value = $sample.namedLocations } }
    $id = [regex]::Match($Uri, '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}').Value
    $name = $sample.names[$id]
    if ($Uri -match 'servicePrincipals') { return @{ value = @(@{ displayName = $name.name }) } }
    if (-not $name -or $name.missing) { throw 'Request_ResourceNotFound' }
    @{ displayName = $name.name }
}
