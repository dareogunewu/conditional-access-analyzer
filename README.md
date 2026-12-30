# Conditional Access Analyzer

[![Test](https://github.com/dareogunewu/conditional-access-analyzer/actions/workflows/test.yml/badge.svg)](https://github.com/dareogunewu/conditional-access-analyzer/actions/workflows/test.yml)

Review your Microsoft Entra Conditional Access policies on your own computer, without giving your policy data to a hosted website.

This project builds a localhost-only copy of [Policy Analyzer](https://github.com/Jhope188/ca-policy-analyzer) by Jon Hope. It also adds a report and a guide for the **Microsoft-managed policies** that Microsoft creates in tenants.

![Policy Analyzer dashboard with sample data](docs/images/dashboard.png)

*Policy Analyzer running locally with the made-up sample tenant from its own repository.*

## How it works

[![Architecture: code comes in once and tenant data stays on the workstation](docs/images/architecture.svg)](docs/architecture.md)

The [architecture guide](docs/architecture.md) covers the trust zones, threat model, tested controls and known limits.

## What you get

- **Findings and scores** for your policies: risky exclusions, known bypasses, CIS alignment and baseline gaps
- **Reports** in JSON, Excel and PowerPoint, created in your browser
- **A Microsoft-managed policy report** showing state, estimated enable date, emergency access exclusions and possible overlap
- **Blocked connections:** the page can connect only to your own computer. The [test results](docs/architecture.md#evidence-trying-to-get-data-out) include the one known gap

## Quick start

**1. Build the app** on a machine with internet access, PowerShell 7, Git and Node.js 22 or later. No tenant data is needed here.

```powershell
git clone https://github.com/dareogunewu/conditional-access-analyzer
cd conditional-access-analyzer
./scripts/Build-LocalPolicyAnalyzer.ps1
```

**2. Export your policies** on your work machine. Copy the `PolicyAnalyzer-Local` folder there first if you built it elsewhere.

```powershell
cd PolicyAnalyzer-Local
Install-Module Microsoft.Graph.Authentication -Scope CurrentUser
./ca-offline-export.ps1
```

**3. Analyze them.** Start the app, choose **Upload export**, and pick `ca-offline-export.json`. The browser reads the file from disk; it isn't sent anywhere.

```powershell
./Start-PolicyAnalyzer.ps1
```

**4. Check your Microsoft-managed policies.**

```powershell
./Get-ManagedPolicyReport.ps1 -Path ./ca-offline-export.json -EmergencyAccessId <object-id> | Format-List
```

See the [setup guide](docs/setup.md) for permissions, options and troubleshooting.

## Documentation

| Guide | What it covers |
|---|---|
| [Setup](docs/setup.md) | Requirements, permissions, options and common problems |
| [Architecture](docs/architecture.md) | Trust zones, data flow, threat model, tested controls and design decisions |
| [Microsoft-managed policies](docs/microsoft-managed-policies.md) | What they are and how to handle them safely |
| [Security](SECURITY.md) | Handling exports and reporting a problem |

## Good to know

- The export script signs in to **your own tenant** through Microsoft Graph with read-only permissions. That is the only step that uses tenant data over the network.
- **Connect tenant** and GitHub template import are visible in the app but don't work in this build, on purpose.
- Don't use the app's **MCP** page with real data unless your organization allows it. It connects the analyzer to an AI client.
- Results support a review; they don't replace one. Test policy changes in report-only mode.

## Also in this repository

`Get-AzureADRoleAssignments.ps1` is a separate, older script that reports directory role assignments. It isn't part of the local analyzer or its tests beyond a syntax check.

The earlier web app and PowerPoint scripts were replaced by this version. They remain in the [commit history](https://github.com/dareogunewu/conditional-access-analyzer/commits/main).

## Credits and license

Policy Analyzer is by [Jon Hope](https://conditionalaccess.tech/) and its contributors. Its README states the MIT license. This repository doesn't contain its source code: the build script downloads one pinned version and changes one line, the list of allowed connections.

The scripts and documentation here are under the [MIT license](LICENSE). This is an independent project, not affiliated with or endorsed by Microsoft or the Policy Analyzer authors.
