# Architecture

Two trends pull security teams in opposite directions. Policies are sensitive, so they should stay inside. AI agents are useful, so they need access.

This design does both. **The code comes to the data, the agent gets answers instead of raw files, and only a person can change anything.**

![Architecture: agents review, people decide](images/architecture.svg)

*Numbers match the [data flow](#data-flow). C1 to C6 match the [controls](#controls). For slides, use the [PNG version](images/architecture.png).*

## Principles

1. **One engine, three doors.** People, pipelines and agents get the same answer, because the same code produces it.
2. **Facts from code, judgment from people.** The engine decides what is true about a policy. An AI model only explains and recommends.
3. **Read-only by construction.** The project has no write tool, and the export sends only GET requests.
4. **Nothing to trust but the source.** The analyzer uses no packages, no build service and no hosted backend.
5. **Every claim has a test.** The tests try to break the promises made on this page.

## Components

| Component | Purpose | Needs |
|---|---|---|
| `Export-ConditionalAccess.ps1` | Reads policies, named locations and names from Graph | PowerShell 7, one Microsoft module |
| `src/engine.js` | All analysis. Pure functions with no network, storage or page access | Nothing |
| `ConditionalAccessAnalyzer.html` | The app for people, built from `src/` | A browser |
| `src/pptx.js`, `src/reports.js` | PowerPoint and CSV writers | Nothing |
| `agent/cli.js` | Command line for pipelines | Node.js 22 or later |
| `agent/mcp-server.js` | Tools for AI agents, over standard input and output | Node.js 22 or later |
| `agent/Invoke-Review.ps1` | Scheduled run: export, analyze, compare, report | PowerShell 7 and Node.js |

## Data flow

| Step | What happens | What moves |
|---|---|---|
| 1 | The export script signs in as a user, an app with a certificate, or a managed identity | Credentials go to Entra ID only |
| 2 | It reads from Microsoft Graph | Policies, locations and names |
| 3 | It writes a dated JSON file | Confidential data, on your disk |
| 4 | The engine turns the file into facts, coverage and findings | In memory only |
| 5 | Each door presents the result | Real names for people; labels for agents and pipelines by default |
| 6 | The agent calls read-only tools | Answers with names hidden |
| 7 | The agent's recommendation and the report reach a person | A proposal, not a change |
| 8 | The person tests and applies the change in Entra | The next export confirms it |

```mermaid
sequenceDiagram
    actor Person
    participant Job as Unattended review
    participant Graph as Microsoft Graph
    participant Engine
    participant Agent as AI agent
    Job->>Graph: GET policies and names
    Graph-->>Job: Results
    Job->>Engine: Compare with the last export
    Engine-->>Job: New and resolved findings
    Agent->>Engine: get_overview, compare_with_previous
    Engine-->>Agent: Facts with names hidden
    Agent->>Engine: get_policy "Policy 3"
    Engine-->>Agent: Who, what, when, result
    Agent-->>Person: Recommendation with evidence
    Person->>Person: Check, test and approve
    Person->>Graph: Make the change in Entra
```

**What reaches the AI provider?** Whatever the tools return: policy structure, states, dates, findings and labels. If your model is hosted, that leaves your network. Use a provider your organization has approved, or a local model.

## Inside the engine

| Stage | Input | Output |
|---|---|---|
| Normalize | Graph JSON | One plain object per policy. Unknown fields are kept in the original |
| Classify | Policy facts | Purpose, and source: Microsoft, a template or you |
| Coverage | Policies and eight goals | In place, partial, report-only or missing, with the reasons |
| Findings | Policies, names, emergency access IDs | Level, evidence, action and Microsoft guidance |
| Compare | Two exports | Added, removed and changed policies; new and resolved findings |
| Present | Any result | Real names or stable labels |

The engine separates MFA that is **enforced** from MFA that is **offered**. A policy that accepts "MFA *or* a compliant device" isn't counted as MFA for all users.

## Controls

| ID | Control | How it works | Tested by |
|---|---|---|---|
| **C1** | Read-only access | Only read permissions are requested, and only GET is sent. A warning appears if the sign-in already holds common write permissions | `Test-Scripts.ps1`, with a stand-in that refuses anything except GET |
| **C2** | Private local storage | Files stay in a folder you choose. Default names are in `.gitignore` | Review the folder's permissions yourself |
| **C3** | Pure analysis code | No dependencies, network or storage | `engine.test.js` |
| **C4** | Browser lockdown | Content Security Policy blocks all connections. Script and style must match a hash. Policy text is never treated as HTML | `test_egress.py` |
| **C5** | Names hidden | Policies, users, groups, resources and locations become labels. Role names stay | `engine.test.js`, `agent.test.js` |
| **C6** | Fixed read-only tools | Six tools, checked inputs, one folder set at start, no open port | `agent.test.js` |

### Browser test results

| Attempt from inside the page | Result |
|---|---|
| `fetch`, `XMLHttpRequest`, `sendBeacon` | Blocked |
| `WebSocket`, `EventSource` | Blocked |
| Image, script file, stylesheet, frame | Blocked |
| Form post | Blocked |
| Injected inline script | Blocked |
| Normal use, including both reports | No web request made |

*Chrome on Linux, December 30, 2026. The same test runs on every pull request.*

A Content Security Policy can't stop a page from navigating to another address. No code here does that except when you select a guidance link, and injected scripts don't run. For the most sensitive tenants, work offline after the export.

## Threat model

| Threat | Response | What remains |
|---|---|---|
| The agent makes a harmful change | C1 and C6. There is nothing to call | A person could follow bad advice. Review and test first |
| The agent is wrong | Facts come from the engine. Instructions ask it to cite them | It can still misread results |
| A policy name contains instructions for the AI | C5 hides names. Instructions say to treat tenant text as data | With `--show-names`, this risk returns |
| Tenant details reach an AI provider | C5 | Structure, states and dates are still visible |
| The export is stolen | C2, plus your disk encryption and access controls | This project doesn't encrypt files |
| The automation identity is stolen | C1. Use a certificate or managed identity, not a secret | It can read the directory until it is revoked |
| A changed HTML file is swapped in | Get it from this repository and compare its hash. `node build.js --check` rebuilds and compares it | Someone who controls the repository could change both |
| A malicious export is opened | C4, input checks and no HTML rendering | Browser flaws |

**Out of scope:** a compromised workstation, administrator account or AI client.

## Design decisions

| Decision | Alternative | Why |
|---|---|---|
| **No write access for the agent** | Let it apply approved changes | A Conditional Access mistake can lock out a whole tenant. Approval belongs outside the agent |
| **Engine decides, AI explains** | Ask a model to judge raw policies | The same input always gives the same findings |
| **One HTML file** | A web app with a backend | Nothing to host, patch or trust, and it works offline |
| **No packages in the analyzer** | Use libraries for PowerPoint and MCP | Anyone can read all of it. The cost is maintaining more code here |
| **Goals instead of a score** | A grade out of 100 | A single number hides why, and invites gaming |
| **Export first, analyze later** | Query Graph live | Repeatable results, history, and no token in the browser |
| **Names hidden by default for AI** | Show everything | Most analysis doesn't need names. People can match a label locally with `--who` |
