// Writes tests/sample-export.json. Every name, ID and policy is made up.
const fs = require('node:fs'), path = require('node:path');
const uid = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BREAK_GLASS = uid('a', 1), PILOT = uid('b', 1), SERVICE = uid('b', 2), OLD_GROUP = uid('b', 9), TEAMS = uid('b', 3);
const APP = uid('c', 1), OFFICE = uid('d', 1), GA = '62e90394-69f5-4237-9190-012177145e10', TEMPLATE = uid('e', 1);
let n = 0;
function policy(displayName, state, created, { users = {}, apps = {}, grant, operator = 'OR', strength = null, session = null, templateId = null, ...conditions }) {
  return {
    id: uid('f', ++n), displayName, state, createdDateTime: created, modifiedDateTime: created, templateId,
    conditions: {
      users: { includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], excludeRoles: [], ...users },
      applications: { includeApplications: ['All'], excludeApplications: [], includeUserActions: [], ...apps },
      clientAppTypes: ['all'], ...conditions,
    },
    grantControls: grant || strength ? { operator, builtInControls: grant || [], authenticationStrength: strength, customAuthenticationFactors: [], termsOfUse: [] } : null,
    sessionControls: session,
  };
}
const ON = 'enabled', OFF = 'disabled', REPORT = 'enabledForReportingButNotEnforced', safe = { excludeUsers: [BREAK_GLASS] };
const legacy = { clientAppTypes: ['exchangeActiveSync', 'other'] };
const policies = [
  policy('Require MFA for all users', ON, '2025-03-10T09:00:00Z', { users: { ...safe, excludeGroups: [SERVICE] }, grant: ['mfa'], locations: { includeLocations: ['All'], excludeLocations: [OFFICE] } }),
  policy('Block legacy authentication', ON, '2025-03-10T09:00:00Z', { users: safe, grant: ['block'], ...legacy }),
  policy('Administrators need MFA', ON, '2025-04-02T09:00:00Z', { users: { ...safe, includeUsers: [], includeRoles: [GA] }, grant: ['mfa'] }),
  policy('Compliant device or MFA for Office 365', ON, '2025-06-18T09:00:00Z', { users: { ...safe, excludeGroups: [OLD_GROUP] }, apps: { includeApplications: ['Office365'] }, grant: ['compliantDevice', 'mfa'] }),
  policy('Payroll: sign in again every hour', ON, '2025-08-21T09:00:00Z', { users: { includeUsers: [], includeGroups: [PILOT] }, apps: { includeApplications: [APP] }, session: { signInFrequency: { isEnabled: true, value: 1, type: 'hours', frequencyInterval: 'timeBased' } } }),
  policy('Risky sign-ins need MFA', REPORT, '2026-08-01T09:00:00Z', { users: {}, grant: ['mfa'], signInRiskLevels: ['high', 'medium'] }),
  policy('Protect security info registration', OFF, '2025-09-01T09:00:00Z', { users: safe, apps: { includeApplications: [], includeUserActions: ['urn:user:registersecurityinfo'] }, grant: ['mfa'], templateId: TEMPLATE }),
  policy('Microsoft-managed: Block device code flow', REPORT, '2026-11-12T09:00:00Z', { users: { ...safe, excludeGroups: [TEAMS] }, grant: ['block'], authenticationFlows: { transferMethods: 'deviceCodeFlow' }, templateId: TEMPLATE }),
  policy('Microsoft-managed: Block legacy authentication', OFF, '2026-09-01T09:00:00Z', { users: safe, grant: ['block'], ...legacy, templateId: TEMPLATE }),
  policy('Microsoft-managed: Multifactor authentication for all users', REPORT, '2026-12-18T09:00:00Z', { grant: ['mfa'], templateId: TEMPLATE }),
];
const names = {
  [BREAK_GLASS]: { name: 'Emergency access 1', type: 'user' }, [PILOT]: { name: 'Payroll team', type: 'group' },
  [SERVICE]: { name: 'Service accounts', type: 'group' }, [TEAMS]: { name: 'Teams Rooms devices', type: 'group' },
  [OLD_GROUP]: { missing: true }, [APP]: { name: 'Payroll', type: 'application' }, [GA]: { name: 'Global Administrator', type: 'role' },
};
const sample = { schema: 'conditional-access-export/1', exportedAt: '2026-12-30T09:00:00Z', tenantId: uid('9', 1),
  policies, namedLocations: [{ id: OFFICE, displayName: 'Head office', isTrusted: true }], names };
fs.writeFileSync(path.join(__dirname, 'sample-export.json'), JSON.stringify(sample, null, 2) + '\n');
