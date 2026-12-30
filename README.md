# Conditional Access Analyzer

[![Test](https://github.com/dareogunewu/conditional-access-analyzer/actions/workflows/test.yml/badge.svg)](https://github.com/dareogunewu/conditional-access-analyzer/actions/workflows/test.yml)

See what your Microsoft Entra Conditional Access policies really protect, without sending them to anyone's website.

- **For people:** one HTML file. No install, no server, no sign-in.
- **For AI agents:** a local MCP server with six read-only tools. Names are hidden by default.
- **For pipelines:** a command line that reports what changed and sets an exit code.

All three use the same analysis engine. It has no third-party code.

![The overview page with sample data](docs/images/overview.png)

**[See the live demo](https://conditional-access-analyzer.vercel.app/demo)** with made-up data. To check your own policies, download it. The website can't open your files.

## Quick start

You need PowerShell 7 for the export. Try the app first without it: open `ConditionalAccessAnalyzer.html` and choose **Try sample data**.

```powershell
git clone https://github.com/dareogunewu/conditional-access-analyzer
cd conditional-access-analyzer
Install-Module Microsoft.Graph.Authentication -Scope CurrentUser
./Export-ConditionalAccess.ps1
```

Then open `ConditionalAccessAnalyzer.html` and choose **Open policy export**. The browser reads the file from your disk; it isn't uploaded.

## What it checks

- **Coverage of eight baseline goals**, such as MFA for all users and blocked legacy authentication. Report-only policies never count as protection.
- **Risky exceptions:** excluded admin roles, locations and resources, or missing emergency access.
- **Policies that look like protection but aren't:** empty scope, old report-only policies, and MFA that is only one of several options.
- **Microsoft-managed policies:** when they could turn on, which of your policies are similar, and what to do next.

Results are shown as goals and evidence. There is no made-up score. See [every check](docs/checks.md).

**Reports:** PowerPoint with one slide per policy, and CSV. Turn on **Hide names** before you share either one.

## Use it with an AI agent

```mermaid
flowchart LR
    export["Scheduled export"] --> engine["Analysis engine"] --> agent["AI agent explains<br/>and recommends"] --> person{"A person<br/>decides"} --> entra["Change made<br/>in Entra"]
    entra -.-> export
```

The agent can investigate, compare and recommend. It can't change a policy, because no tool or permission for that exists here. See the [agent guide](docs/agent.md).

## Documentation

| Guide | What it covers |
|---|---|
| [Architecture](docs/architecture.md) | Design, data flow, controls, threat model and decisions |
| [AI agents and automation](docs/agent.md) | MCP setup, scheduled reviews and guardrails |
| [Microsoft-managed policies](docs/microsoft-managed-policies.md) | How to handle the policies Microsoft adds to your tenant |
| [Checks](docs/checks.md) | What each check means and its limits |
| [Security](SECURITY.md) | Protecting exports and reporting a problem |

## Limits

- It reads configuration, not sign-in logs. It can't tell you who was affected.
- It doesn't look inside groups, so it can't confirm that an excluded group has the right members.
- Results support a review; they don't replace one. Test changes in report-only mode.

## Also here

`Get-AzureADRoleAssignments.ps1` is a separate script that reports directory role assignments.

## License

[MIT](LICENSE). An independent project, not affiliated with or endorsed by Microsoft.
