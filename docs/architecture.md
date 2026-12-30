# Architecture

Most Conditional Access tools ask for a trade: insight into your policies in exchange for a third-party app with consent in your tenant, or a policy export pasted into someone else's website.

This design removes the trade. **It brings the code to the data, then takes away the code's ability to connect out.**

![Trust-boundary architecture of Conditional Access Analyzer](images/architecture.svg)

*Numbers match the [data flow](#data-flow). C1 to C7 match the [controls](#controls). For slides, use the [PNG version](images/architecture.png).*

## The idea in four rules

1. **Code and data arrive by different routes.** Public code comes through the build. Tenant data comes only from your own tenant. They meet in one place, the browser on your workstation.
2. **No new app for this tool in your tenant.** The export uses Microsoft Graph PowerShell with delegated, read-only permissions.
3. **The analyzer isn't trusted with a network.** The browser enforces a rule that the page can connect only to its own origin.
4. **Every claim can be tested.** The repository includes the test that tries to send data out.

## Trust zones

| Zone | Holds | Trusted for | Not trusted for |
|---|---|---|---|
| **Supply chain** | Public source and packages | Providing the pinned version | Seeing tenant data |
| **Workstation** | Export, reports, scripts | Storing tenant data | Publishing it |
| **Browser sandbox** | Tenant data in memory | Running the analysis | Making outside connections |
| **Microsoft cloud** | Your tenant | Sign-in and policy data | Nothing else is sent there |
| **Rest of the internet** | Nothing | Nothing | Everything |

## Data flow

| Step | From and to | What moves | Protection |
|---|---|---|---|
| 1 | GitHub and npm to build script | Source at one commit, locked packages | C1, C2 |
| 2 | Build script to bundle | Static files with the connection rule rewritten | C3 |
| 3 | Bundle to local server | App files only | Copied as a folder |
| 4 | Export script to Entra ID | Interactive sign-in | C4 |
| 5 | Microsoft Graph to export script | Policies, locations, app and directory names, licenses, optional sign-in summary | C4, HTTPS |
| 6 | Export script to disk | `ca-offline-export.json` | C7, your disk controls |
| 7 | Local server to browser | HTML, CSS and JavaScript | C5, C6 |
| 8 | Disk to browser memory | The export, through the file picker | Never sent to the server |
| 9 | Browser to disk | JSON, Excel and PowerPoint reports | Created in the page |
| 10 | Disk to managed policy report | The same export | No network calls |

```mermaid
sequenceDiagram
    actor Admin
    box Microsoft cloud
        participant Entra as Entra ID
        participant Graph as Microsoft Graph
    end
    box Workstation
        participant Export as Export script
        participant Disk
        participant Server as Local server
        participant Page as Browser sandbox
    end
    Admin->>Export: Run
    Export->>Entra: Delegated sign-in, read-only scopes
    Entra-->>Export: Access token
    Export->>Graph: Read policies and related names
    Graph-->>Export: Results
    Export->>Disk: Write JSON
    Note over Entra,Export: The network is no longer needed
    Page->>Server: GET app files
    Server-->>Page: Files and connection rule
    Admin->>Page: Choose the export
    Disk-->>Page: Read file into memory
    Page->>Page: Run analysis engines
    Page->>Disk: Save reports
```

## Inside the sandbox

The app is a static site with no backend. Everything after the file picker is a set of functions over one in-memory object, the **tenant context**.

| Stage | Upstream module | Result |
|---|---|---|
| Parse and normalize | `offline-import.ts` | One consistent model from different export formats. Files over 20 MB are refused |
| Policy checks | `analyzer.ts` | Findings with severity, evidence and a recommendation |
| Template matching | `template-matcher.ts` | Policies present, partial or missing against a baseline |
| CIS alignment | `cis-benchmarks.ts` | Pass, fail, manual or not applicable |
| Named locations | `location-analyzer.ts` | How each location is used |
| Persona coverage | `persona-coverage.ts` | Which controls reach admins, staff, guests and workloads |
| Zero Trust scorecard | `zero-trust-scorecard.ts` | Three pillar scores built from the results above |
| Composite score | `analyzer.ts` | CIS (50), template coverage (25), configuration quality (25) |
| Exporters | `export-utils.ts`, `analysis-export.ts` | Excel, PowerPoint and JSON files |

These modules belong to [Policy Analyzer](https://github.com/Jhope188/ca-policy-analyzer). The table describes the commit pinned in the build script.

## Controls

| ID | Control | How it works | If it fails |
|---|---|---|---|
| **C1** | Pinned commit | The build fetches one full commit SHA | The build stops if that commit can't be fetched |
| **C2** | Locked dependencies | `npm ci` installs the versions in the upstream lock file and checks their hashes | The install stops on a mismatch |
| **C3** | Build fails closed | The script replaces exactly one `connect-src` rule, then checks the built page | No bundle is produced |
| **C4** | Delegated, read-only access | Every Graph scope requested is a read scope, limited by the signed-in user's role | Graph denies the request |
| **C5** | Loopback binding | The server listens on `localhost`, accepts GET and HEAD, and stays inside `app/` | Other methods get 405, other paths 404 |
| **C6** | Connection rule set twice | Content Security Policy in the page **and** the response header | The browser applies both, so either one still blocks |
| **C7** | Export kept out of Git | `.gitignore` covers default export and report names | Renamed files aren't covered. Check your commits |

## Evidence: trying to get data out

`tests/test_egress.py` opens the running app and attempts each route from inside the page.

| Attempt | Result | Rule that stopped it |
|---|---|---|
| `fetch` | Blocked | `connect-src` |
| `XMLHttpRequest` | Blocked | `connect-src` |
| `sendBeacon` | Blocked | `connect-src` |
| `WebSocket` | Blocked | `connect-src` |
| `EventSource` | Blocked | `connect-src` |
| Image request | Blocked | `img-src` |
| Script request | Blocked | `script-src` |
| Stylesheet request | Blocked | `style-src` |
| Frame | Blocked | `frame-src` |
| Form post | Blocked | `form-action` |
| **Page navigation** | **Not blocked** | Outside what this policy can control |

*Run in Chrome on Linux on December 30, 2026, against the pinned commit. The list covers common routes, not every browser feature.*

**The gap matters.** Malicious code in the page could put data in a web address and navigate to it. You would see the page change, but the request would already be gone. **To close it, disconnect from the network after the export.** Steps 7 to 10 work offline. If you must stay connected, use an isolated machine or block that browser's outbound traffic.

## Threat model

| Threat | Response | What remains |
|---|---|---|
| The analyzer or a package is malicious | C1, C2 and C6. It has no direct connection out | Navigation, unless you work offline. Pinning isn't a code audit |
| Upstream is compromised later | C1. Updates need a reviewed change of commit | A bad version could still be approved |
| The build weakens the connection rule | C3 and C6 | A future browser feature may need a new rule |
| Someone on your network opens the app | C5 | Other users of the same computer may reach the port. It serves no tenant data |
| The export is stolen from disk | Your disk encryption and access controls | This project doesn't encrypt it |
| The export is committed to Git | C7 and [SECURITY.md](../SECURITY.md) | Renamed files |
| The export script changes a policy | C4. Only read permissions are requested | A Graph session with broader consent carries its existing scopes |
| A browser extension reads the page | Use a clean profile | Not controlled by this project |

**Out of scope:** a compromised workstation, a compromised administrator account, and flaws in the browser itself.

## Design decisions

| Decision | Alternative | Why |
|---|---|---|
| **Offline export** instead of live sign-in | Sign in from the page | The page never holds a Graph token, so there is no token to steal from it |
| **Rewrite one rule** instead of maintaining a fork | Copy and change the app | One small change is easy to review, and credit stays with the author |
| **PowerShell server** instead of Node.js | `npx serve` | The work machine needs no Node.js, npm or extra packages |
| **Local server** instead of opening the file | `file://` | The app's web paths need an origin, and the server can add a second connection rule |
| **Separate build and work machines** are supported | One machine only | Locked-down workstations never need access to GitHub or npm |
| **Report script reads the export** | Query Graph again | One sign-in, one dataset, and the same evidence for both tools |

## Check it yourself

```powershell
# The built page allows connections only to itself
Select-String -Path ./PolicyAnalyzer-Local/app/index.html -Pattern "connect-src" -Quiet

# The server refuses anything except reads
Invoke-WebRequest http://localhost:8765/ -Method Post -SkipHttpErrorCheck | Select-Object StatusCode

# Try to get data out of the page
pip install playwright
playwright install chromium
python ./tests/test_egress.py
```

You can also open the browser's developer tools, choose **Network**, and import the sample export. Every request should go to `localhost`.

## Updating the pinned version

1. Review the changes between the current commit and the new one [upstream](https://github.com/Jhope188/ca-policy-analyzer/commits/main).
2. Look for new network calls, and changes to `src/app/layout.tsx` or `public/ca-offline-export.ps1`.
3. Build it with `./scripts/Build-LocalPolicyAnalyzer.ps1 -Commit <full-sha>` and run both tests.
4. Update the default `$Commit` value, the test date and the results on this page.
