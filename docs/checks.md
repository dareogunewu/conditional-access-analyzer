# Checks

Every check is a rule in [`src/engine.js`](../src/engine.js). The same export and date always give the same result.

## Baseline goals

| Goal | In place when an enabled policy... |
|---|---|
| [MFA for all users](https://learn.microsoft.com/entra/identity/conditional-access/policy-all-users-mfa-strength) | Enforces MFA for all users and all resources |
| [Phishing-resistant MFA for administrators](https://learn.microsoft.com/entra/identity/conditional-access/policy-admin-phish-resistant-mfa) | Enforces a phishing-resistant strength on all resources, for roles that include Global Administrator |
| [Legacy authentication blocked](https://learn.microsoft.com/entra/identity/conditional-access/policy-block-legacy-authentication) | Blocks both legacy client types for all users and resources |
| [Device code flow blocked](https://learn.microsoft.com/entra/identity/conditional-access/policy-block-authentication-flows) | Blocks the flow for all users and resources |
| [Security information registration protected](https://learn.microsoft.com/entra/identity/conditional-access/policy-all-users-security-info-registration) | Applies a control to the registration action for all users |
| [Risky sign-ins challenged](https://learn.microsoft.com/entra/identity/conditional-access/policy-risk-based-sign-in) (P2) | Enforces MFA or blocks at high sign-in risk |
| [High-risk users remediated or blocked](https://learn.microsoft.com/entra/identity/conditional-access/policy-risk-based-user) (P2) | Requires remediation, a password change or a block at high user risk |
| [Managed device required](https://learn.microsoft.com/entra/identity/conditional-access/policy-all-users-device-compliance) | Requires a compliant or hybrid joined device for all users and resources |

**Partial** means a policy is on but leaves something out, such as a location, resource, role or guests. **Report-only** and **off** policies don't protect anyone, so they never count.

User and group exclusions don't make a goal partial, because emergency access accounts must be excluded. Review them on the Policies page.

## Findings

| Code | Finding | Level |
|---|---|---|
| CA-01 | Emergency access isn't excluded, or nothing is | High; Medium in report-only |
| CA-02 | MFA is skipped from some locations | Medium |
| CA-03 | Resources left out of a broad policy | Medium |
| CA-04 | More than five users excluded one by one | Medium |
| CA-05 | MFA is only one of several options | Low |
| CA-06 | Administrator roles are excluded | High |
| CA-07 | The policy has no users or no resources | Low |
| CA-08 | A referenced object couldn't be found | Low |
| CA-09 | Your report-only policy was created more than 30 days ago | Low |
| CA-10 | Microsoft could turn on a policy | High when the estimate has passed; otherwise Medium |
| CA-11 | Two policies have the same purpose | Info |
| CA-12 | A baseline goal isn't in place | High, Medium or Low |

## Limits

- Coverage judges policies one at a time. Several narrow policies that together cover everyone still show as partial.
- "Same purpose" is a prompt to compare, not proof that one is redundant.
- A missing reference may mean a deleted object, or one the export account can't see.
- Group members, sign-in logs, security defaults and authentication method settings aren't read.
- Excluding emergency access through a nested group isn't detected.
