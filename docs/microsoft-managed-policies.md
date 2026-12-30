# Handling Microsoft-managed Conditional Access policies

Microsoft creates some Conditional Access policies directly in eligible tenants. They start in report-only mode, and **Microsoft turns them on later if you do nothing**. This guide shows how to find them, test them and make a deliberate choice.

*Checked against Microsoft Learn on December 30, 2026. Microsoft changes these policies, so confirm details in the [official article](https://learn.microsoft.com/entra/identity/conditional-access/managed-policies).*

## The short version

1. Find every policy created by Microsoft.
2. Exclude your emergency access accounts.
3. Review the impact while the policy is in report-only mode.
4. Choose: turn it on, replace it with your own policy, or turn it off for a recorded reason.
5. Watch for new policies and changes.

## What you can and can't change

| Action | Allowed? |
|---|---|
| Set the state to On, Off or Report-only | Yes |
| Exclude identities | Yes |
| Change conditions or grant controls | No. Duplicate the policy and edit the copy |
| Rename or delete it | No |

Microsoft can update these policies and add newly eligible identities to their scope. It says those scope updates keep the exclusions you set.

## Timeline

```mermaid
flowchart LR
    created["Policy appears<br/>Report-only"] --> review["You review impact"]
    review --> decide{"Your decision"}
    decide -->|Turn on| on["On"]
    decide -->|Opt out| off["Off"]
    decide -->|No action| notice["Microsoft notice<br/>about 2 weeks before"] --> auto["Microsoft turns it on<br/>normally 30+ days after creation"]
```

Some policies can be enabled sooner than 30 days. The dates that count are in the **Microsoft 365 Message center**, Microsoft's emails and the policy details.

## Step 1: Find them

**In the Entra admin center:** go to **Entra ID > Conditional Access > Policies** and look for **Microsoft** in the **Created by** column.

**From your offline export:**

```powershell
./Get-ManagedPolicyReport.ps1 -Path ./ca-offline-export.json -EmergencyAccessId <object-id> | Format-List
```

| Field | Meaning |
|---|---|
| `Kind` | `Managed` means the name starts with `Microsoft-managed:`. `Check` means it came from a template, so confirm who created it |
| `EarliestAutoEnable` | Creation date plus 30 days. **An estimate, not Microsoft's schedule** |
| `EmergencyAccessExcluded` | Whether every ID you listed is excluded directly. If you exclude a group, list the group's ID |
| `PossibleOverlap` | Other policies with a similar purpose. Compare their scope before you act |
| `NextStep` | A prompt for your review, not a decision |

**In Policy Analyzer:** the Findings tab lists managed policies it detects. Be careful with **Hide Microsoft** on the Policies tab: it also hides policies your team created from a template, because it relies on the template ID.

## Step 2: Protect emergency access

Exclude your [emergency access accounts](https://learn.microsoft.com/entra/identity/role-based-access-control/security-emergency-access) before any managed policy is turned on. Do this first, even if you plan to turn the policy off.

Then review service accounts. A policy for all users can include accounts used by scripts or synchronization. Move that work to managed identities where you can, and keep exclusions few, documented and monitored.

## Step 3: Review the impact

1. Open the policy and select **Policy impact** to see how it affects interactive sign-ins.
2. Go to **Entra ID > Monitoring & health > Sign-in logs**, open a sign-in, and check the **Report-only** tab.
3. For service principal policies, use the **Service principal sign-ins** log.

| Result | What to do |
|---|---|
| Report-only: Success | The requirements were already met |
| Report-only: User action required | The user would be prompted, for example for MFA. Make sure they are registered |
| Report-only: Failure | The user would be blocked or fail a requirement. Investigate before turning it on |
| Report-only: Not applied | The policy didn't match. Confirm that's what you expect |

## Step 4: Decide

| Your situation | Suggested choice |
|---|---|
| You have no equivalent policy and the impact is acceptable | **Turn on** the managed policy |
| You need different scope or controls | **Duplicate** it, test the copy in report-only, turn the copy on, then turn the managed one off |
| Your enabled policy already gives the same or stronger protection | **Turn off** the managed policy, or keep both if the overlap causes no trouble |
| The impact would break something important | **Fix the cause or add a narrow exclusion.** Turn the policy off only as a temporary, recorded exception |

Before you turn a managed policy off, confirm that your replacement is **On**, not report-only, and covers the same users, resources and client types. Two policies with similar names can have very different exclusions.

When several policies apply to a sign-in, all of them must be satisfied, and a block wins. Turning on a second policy doesn't loosen the first.

## What to check for each policy

| Microsoft-managed policy | Check before it's enabled |
|---|---|
| Block legacy authentication | Old mail clients, and devices or apps that use IMAP, POP3 or SMTP |
| Block device code flow | Teams Rooms and other shared devices, and command-line tools that sign in with a code. See [guidance for Teams devices](https://learn.microsoft.com/entra/identity/conditional-access/policy-teams-devices-device-code-flow) |
| MFA for admins accessing Microsoft admin portals | Every admin is registered for MFA; emergency access is excluded |
| MFA for all users | Registration coverage, service accounts and emergency access |
| MFA for per-user MFA users | Plan the move away from per-user MFA. If editing fails, use **Edit** under **Excluded identities** |
| MFA and reauthentication for risky sign-ins | Whether it covers all users or the group Microsoft created, which is limited by P2 licenses |
| Block access for high-risk users | Who investigates and clears user risk, and how quickly |
| Require remediation for high-risk users | MFA registration, and password hash sync in hybrid tenants. Guests aren't supported |
| Block high-risk service principals | Application owners and automated jobs. It covers single-tenant service principals only |
| Block all high-risk agents (preview) | Which agent identities exist and who owns them |

## Baseline security mode is different

Two policies can show **Baseline security mode** in **Created by**: *Require phishing-resistant authentication for admins* and *Block legacy authentication*. An administrator creates them, and they are [managed in the Microsoft 365 admin center](https://learn.microsoft.com/microsoft-365/baseline-security-mode/baseline-security-mode-settings).

Before requiring phishing-resistant authentication, make sure every admin has a working method, such as a passkey, and has tested it. Otherwise you can lock out your administrators.

## Step 5: Keep watching

- Follow **Message center** posts about Conditional Access.
- In **Audit logs**, set **Service** to **Conditional Access** and look for targets that start with `Microsoft-managed:`.
- To find changes made by Microsoft, run this read-only query in [Graph Explorer](https://developer.microsoft.com/graph/graph-explorer). It needs `AuditLog.Read.All` and directory read access.

```http
GET https://graph.microsoft.com/v1.0/auditLogs/directoryAudits?$filter=initiatedBy/app/displayName eq 'Microsoft Managed Policy Manager' and category eq 'Policy'
```

- Export again after changes and keep a dated record of each decision:

| Policy | Created | Decision | Reason | Replacement policy | Owner | Review date |
|---|---|---|---|---|---|---|
| Microsoft-managed: ... | | On / Off / Replaced | | | | |

## Common mistakes

- **Leaving a policy in report-only** and assuming it will stay there.
- **Turning it off because a similar policy exists**, without checking that policy's state and exclusions.
- **Treating a template-based policy as Microsoft-managed.** Your team may own it.
- **Excluding a large group to solve one problem.** Exclude the few accounts that need it and set a review date.

## Sources

- [Microsoft-managed Conditional Access policies](https://learn.microsoft.com/entra/identity/conditional-access/managed-policies)
- [Report-only mode and policy impact](https://learn.microsoft.com/entra/identity/conditional-access/concept-conditional-access-report-only)
- [Conditional Access for workload identities](https://learn.microsoft.com/entra/identity/conditional-access/workload-identity)
- [Emergency access accounts](https://learn.microsoft.com/entra/identity/role-based-access-control/security-emergency-access)
