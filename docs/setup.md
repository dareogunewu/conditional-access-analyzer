# Setup

## Requirements

| Step | You need |
|---|---|
| Build | PowerShell 7, Git, Node.js 22 or later, access to GitHub and npm |
| Export | PowerShell 7, the `Microsoft.Graph.Authentication` module, access to Microsoft Graph |
| Analyze | PowerShell 7 and a current browser |

## Permissions

The export script asks for these delegated permissions. All are read-only, and an administrator may need to consent to them.

| Permission | Used for |
|---|---|
| `Policy.Read.All` | Authentication strength policies |
| `Policy.Read.ConditionalAccess` | Policies, named locations and settings |
| `Application.Read.All` | Application names |
| `Directory.Read.All` | Users, groups and roles that policies refer to |
| `Organization.Read.All` | Tenant name and licenses |
| `AuditLog.Read.All` | Sign-in app summary. Not requested with `-SkipSignInLogs` |

The account also needs a role that can read Conditional Access, such as Security Reader.

## Options

```powershell
# Leave sign-in data out of the export
./ca-offline-export.ps1 -SkipSignInLogs

# Use another port, and don't open a browser
./Start-PolicyAnalyzer.ps1 -Port 9000 -NoBrowser

# Save the managed policy report
./Get-ManagedPolicyReport.ps1 -Path ./ca-offline-export.json | Export-Csv managed-policies.csv
```

## Common problems

**Windows blocks the scripts.** Files copied from another machine can be marked as downloaded. Read them first, then run `Unblock-File *.ps1` in the folder. If your organization requires signed scripts, ask your administrator.

**The build says the destination already exists.** Remove the old folder or choose another one with `-Destination`.

**The build says the security policy wasn't found.** The commit you chose changed that part of the app. Review it before you update the build script.

**The port is in use.** Start with a different `-Port`.

**Connect tenant doesn't work.** That's intended. Use **Upload export**.

**The managed policy report is empty.** No policy name starts with `Microsoft-managed:` and none has a template ID. Check the **Created by** column in the Entra admin center.
