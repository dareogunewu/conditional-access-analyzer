// Analysis engine. Pure functions: no page access, no network, no storage.
const Engine = (() => {
  'use strict';
  const LEARN = 'https://learn.microsoft.com/entra/identity/conditional-access/';
  const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10';
  const PHISHING_RESISTANT_STRENGTH = '00000000-0000-0000-0000-000000000004';
  const PHISHING_RESISTANT_METHODS = ['fido2', 'windowsHelloForBusiness', 'x509CertificateMultiFactor'];
  const EMPTY_ID = '00000000-0000-0000-0000-000000000000';
  const DAY = 86400000;
  const LEVELS = ['High', 'Medium', 'Low', 'Info'];
  const STATES = { enabled: 'On', disabled: 'Off', enabledForReportingButNotEnforced: 'Report-only' };
  const KEYWORDS = {
    All: 'All', None: 'None', GuestsOrExternalUsers: 'Guests and external users', Office365: 'Office 365',
    MicrosoftAdminPortals: 'Microsoft admin portals', AllTrusted: 'All trusted locations',
    'urn:user:registersecurityinfo': 'Register security information', 'urn:user:registerdevice': 'Register or join devices',
  };
  const CONTROLS = {
    block: 'Block access', mfa: 'Require MFA', compliantDevice: 'Require compliant device',
    domainJoinedDevice: 'Require hybrid joined device', approvedApplication: 'Require approved app',
    compliantApplication: 'Require app protection policy', passwordChange: 'Require password change',
    riskRemediation: 'Require risk remediation',
  };

  const list = value => (Array.isArray(value) ? value : value ? [value] : []).filter(Boolean);
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

  // ---------- Reading the export ----------

  /** Accepts this project's export, or a raw Microsoft Graph policy list. */
  function read(json) {
    if (!isObject(json) && !Array.isArray(json)) throw new Error('This file is not a policy export.');
    const raw = Array.isArray(json) ? json : list(json.policies || json.conditionalAccessPolicies || json.value);
    if (!raw.length) throw new Error('No Conditional Access policies were found in this file.');
    if (!raw.every(p => isObject(p) && p.id && p.displayName && isObject(p.conditions))) {
      throw new Error('This file has items that are not Conditional Access policies.');
    }
    const names = new Map();
    for (const [id, entry] of Object.entries(isObject(json.names) ? json.names : {})) names.set(id.toLowerCase(), entry);
    for (const place of list(json.namedLocations)) {
      if (place.id) names.set(place.id.toLowerCase(), { name: place.displayName, type: 'location', trusted: place.isTrusted === true });
    }
    return {
      tenantId: json.tenantId || '', exportedAt: json.exportedAt || '', namesIncluded: names.size > 0, names,
      policies: raw.map(facts).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Reduces one Graph policy to the facts the checks need. */
  function facts(raw) {
    const c = raw.conditions, users = c.users || {}, apps = c.applications || {}, grant = raw.grantControls || {};
    const clients = list(c.clientAppTypes);
    const controls = list(grant.builtInControls);
    const strength = grant.authenticationStrength || null;
    const methods = list(strength && strength.allowedCombinations);
    const guests = field => list(users[field]).length > 0;
    const p = {
      id: raw.id, name: raw.displayName, state: STATES[raw.state] || String(raw.state), created: raw.createdDateTime || '',
      modified: raw.modifiedDateTime || '', templateId: raw.templateId || '', raw,
      include: { users: list(users.includeUsers), groups: list(users.includeGroups), roles: list(users.includeRoles), guests: guests('includeGuestsOrExternalUsers') },
      exclude: { users: list(users.excludeUsers), groups: list(users.excludeGroups), roles: list(users.excludeRoles), guests: guests('excludeGuestsOrExternalUsers') || list(users.excludeUsers).includes('GuestsOrExternalUsers') },
      workloads: list((c.clientApplications || {}).includeServicePrincipals),
      apps: list(apps.includeApplications), excludedApps: list(apps.excludeApplications), actions: list(apps.includeUserActions),
      appFilter: Boolean(apps.applicationFilter),
      clients, platforms: list((c.platforms || {}).includePlatforms), excludedPlatforms: list((c.platforms || {}).excludePlatforms),
      locations: list((c.locations || {}).includeLocations), excludedLocations: list((c.locations || {}).excludeLocations),
      deviceFilter: Boolean((c.devices || {}).deviceFilter),
      flows: list((c.authenticationFlows || {}).transferMethods).join(',').split(',').map(s => s.trim()).filter(s => s && s !== 'none'),
      signInRisk: list(c.signInRiskLevels), userRisk: list(c.userRiskLevels),
      workloadRisk: list(c.servicePrincipalRiskLevels), agentRisk: list(c.agentIdRiskLevels), insiderRisk: list(c.insiderRiskLevels),
      controls, custom: list(grant.customAuthenticationFactors), terms: list(grant.termsOfUse), strength, operator: grant.operator || 'OR',
    };
    p.allUsers = p.include.users.includes('All');
    p.allApps = p.apps.includes('All');
    p.blocks = controls.includes('block');
    p.asksMfa = controls.includes('mfa') || Boolean(strength);
    const choices = controls.length + p.custom.length + p.terms.length + (strength ? 1 : 0);
    p.enforcesMfa = p.asksMfa && (p.operator === 'AND' || choices === 1);
    p.phishingResistant = p.enforcesMfa && Boolean(strength) && (strength.id === PHISHING_RESISTANT_STRENGTH ||
      (methods.length > 0 && methods.every(m => PHISHING_RESISTANT_METHODS.includes(m))));
    p.legacyOnly = clients.length > 0 && clients.every(x => x === 'exchangeActiveSync' || x === 'other');
    p.hasRisk = [p.signInRisk, p.userRisk, p.workloadRisk, p.agentRisk, p.insiderRisk].some(r => r.length);
    const modern = !clients.length || clients.includes('all') || (clients.includes('browser') && clients.includes('mobileAppsAndDesktopClients'));
    p.narrowed = p.hasRisk || p.flows.length > 0 || p.deviceFilter || !modern || p.appFilter ||
      (p.platforms.length > 0 && !p.platforms.includes('all')) || p.excludedPlatforms.length > 0 ||
      (p.locations.length > 0 && !p.locations.includes('All'));
    p.exclusionCount = p.exclude.users.length + p.exclude.groups.length + p.exclude.roles.length;
    p.owner = /^\s*microsoft-managed:/i.test(p.name) ? 'Microsoft' : p.templateId && p.templateId !== EMPTY_ID ? 'Template' : 'You';
    p.purpose = purpose(p);
    return p;
  }

  function purpose(p) {
    if (p.agentRisk.length) return 'Agent risk';
    if (p.workloadRisk.length) return 'Workload risk';
    if (p.workloads.length) return 'Workload access';
    if (p.userRisk.length) return 'User risk';
    if (p.signInRisk.length) return 'Sign-in risk';
    if (p.blocks && p.flows.includes('deviceCodeFlow')) return 'Block device code flow';
    if (p.blocks && p.legacyOnly) return 'Block legacy authentication';
    if (p.actions.includes('urn:user:registersecurityinfo')) return 'Security information registration';
    if (p.asksMfa && p.include.roles.length && !p.allUsers) return 'MFA for administrators';
    if (p.asksMfa && p.allUsers && p.allApps) return 'MFA for all users';
    if (p.controls.includes('compliantDevice') || p.controls.includes('domainJoinedDevice')) return 'Managed devices';
    return p.blocks ? 'Block access' : 'Other';
  }

  // ---------- Baseline coverage ----------
  // Each test returns null when a policy is unrelated, or the list of reasons it covers only part of the goal.

  function gaps(p, { apps = true } = {}) {
    const found = [];
    if (!p.allUsers) found.push('does not include all users');
    if (apps && !p.allApps) found.push('does not include all resources');
    if (p.excludedApps.length) found.push(`excludes ${plural(p.excludedApps.length, 'resource')}`);
    if (p.excludedLocations.length) found.push('skips some locations');
    if (p.exclude.guests) found.push('excludes guests');
    if (p.exclude.roles.length) found.push(`excludes ${plural(p.exclude.roles.length, 'admin role')}`);
    return found;
  }
  const BASELINE = [
    { id: 'mfa-all', title: 'MFA for all users', page: 'policy-all-users-mfa-strength', why: 'A stolen password should not be enough to sign in.',
      test: p => p.enforcesMfa && p.allUsers && p.allApps && !p.narrowed ? gaps(p) : null },
    { id: 'admins', title: 'Phishing-resistant MFA for administrators', page: 'policy-admin-phish-resistant-mfa', why: 'Administrators are the most valuable phishing target.',
      test: p => {
        if (!p.enforcesMfa || p.narrowed || !p.allApps || !(p.include.roles.length || (p.allUsers && p.phishingResistant))) return null;
        const found = [];
        if (!p.phishingResistant) found.push('accepts methods that can be phished');
        if (!p.allUsers && !p.include.roles.includes(GLOBAL_ADMIN)) found.push('does not include Global Administrator');
        if (p.exclude.roles.length) found.push(`excludes ${plural(p.exclude.roles.length, 'admin role')}`);
        if (p.excludedApps.length) found.push(`excludes ${plural(p.excludedApps.length, 'resource')}`);
        if (p.excludedLocations.length) found.push('skips some locations');
        return found;
      } },
    { id: 'legacy', title: 'Legacy authentication blocked', page: 'policy-block-legacy-authentication', why: 'Older protocols cannot ask for MFA.',
      test: p => p.blocks && p.legacyOnly && !p.hasRisk ? [...gaps(p), ...(p.clients.length < 2 ? ['covers only one of two legacy client types'] : [])] : null },
    { id: 'device-code', title: 'Device code flow blocked', page: 'policy-block-authentication-flows', why: 'Attackers trick users into approving a code for them.',
      test: p => p.blocks && p.flows.includes('deviceCodeFlow') ? gaps(p) : null },
    { id: 'registration', title: 'Security information registration protected', page: 'policy-all-users-security-info-registration', why: 'Someone with a stolen password could register their own MFA method.',
      test: p => p.actions.includes('urn:user:registersecurityinfo') && (p.controls.length || p.strength) ? gaps(p, { apps: false }).filter(g => g !== 'skips some locations') : null },
    { id: 'sign-in-risk', title: 'Risky sign-ins challenged', page: 'policy-risk-based-sign-in', license: 'Entra ID P2', why: 'Unusual sign-ins need fresh proof.',
      test: p => p.signInRisk.includes('high') && (p.enforcesMfa || p.blocks) ? gaps(p) : null },
    { id: 'user-risk', title: 'High-risk users remediated or blocked', page: 'policy-risk-based-user', license: 'Entra ID P2', why: 'Accounts with leaked credentials need recovery.',
      test: p => p.userRisk.includes('high') && (p.blocks || p.controls.includes('passwordChange') || p.controls.includes('riskRemediation')) ? gaps(p) : null },
    { id: 'devices', title: 'Managed device required', page: 'policy-all-users-device-compliance', why: 'Limits access from unknown devices.',
      test: p => {
        if (!p.controls.some(c => c === 'compliantDevice' || c === 'domainJoinedDevice')) return null;
        const other = p.operator !== 'AND' && (p.controls.some(c => c !== 'compliantDevice' && c !== 'domainJoinedDevice') || p.strength);
        return [...gaps(p), ...(p.narrowed ? ['applies only in some conditions'] : []), ...(other ? ['accepts another control instead'] : [])];
      } },
  ];

  function coverage(policies) {
    return BASELINE.map(({ test, page, ...goal }) => {
      const matches = policies.map(p => ({ policy: p, limits: test(p) })).filter(m => m.limits);
      const on = matches.filter(m => m.policy.state === 'On');
      const status = on.some(m => !m.limits.length) ? 'In place' : on.length ? 'Partial'
        : matches.some(m => m.policy.state === 'Report-only') ? 'Report-only' : 'Missing';
      return { ...goal, url: LEARN + page, status, matches };
    });
  }

  // ---------- Findings ----------

  const id = value => String(value).toLowerCase();
  const directlyExcluded = p => new Set([...p.exclude.users, ...p.exclude.groups].map(id));
  const appliesToPeople = p => !p.workloads.length && !p.workloadRisk.length && !p.agentRisk.length;

  function findings(data, options) {
    const { emergency, now } = options, out = [];
    const add = (level, code, title, detail, action, p, page) =>
      out.push({ level, code, title, detail, action, policyId: p ? p.id : '', policy: p || null, url: LEARN + (page || 'overview') });
    const active = data.policies.filter(p => p.state !== 'Off');

    for (const p of active) {
      const live = p.state === 'On';
      if (appliesToPeople(p) && (p.allUsers || p.include.roles.length)) {
        const excluded = directlyExcluded(p);
        const missing = emergency.filter(e => !excluded.has(id(e)));
        if (emergency.length && missing.length) {
          add(live ? 'High' : 'Medium', 'CA-01', 'Emergency access is not excluded',
            `${plural(missing.length, 'emergency access entry', 'emergency access entries')} you selected ${missing.length === 1 ? 'is' : 'are'} not excluded directly.`,
            'Exclude your emergency access accounts or their group, then test them.', p, 'plan-conditional-access');
        } else if (!emergency.length && !excluded.size) {
          add(live ? 'High' : 'Medium', 'CA-01', 'No user or group is excluded', 'A mistake in this policy could lock out every administrator it covers.',
            'Exclude your emergency access accounts.', p, 'plan-conditional-access');
        }
      }
      if (live && p.enforcesMfa && p.excludedLocations.length) {
        add('Medium', 'CA-02', 'MFA is skipped from some locations', 'Anyone signing in from an excluded location is not asked for MFA by this policy.',
          'Remove the location exclusion, or confirm that another policy covers it.', p, 'policy-all-users-mfa-strength');
      }
      if (live && p.allApps && p.excludedApps.length) {
        add('Medium', 'CA-03', `${plural(p.excludedApps.length, 'resource')} left out of a broad policy`, 'Sign-ins to the excluded resources are not protected by this policy.',
          'Confirm each exclusion is still needed and is covered elsewhere.', p, 'concept-conditional-access-cloud-apps');
      }
      const direct = p.exclude.users.filter(u => !KEYWORDS[u]).length;
      if (live && p.allUsers && direct > 5) {
        add('Medium', 'CA-04', `${direct} users excluded one by one`, 'Individual exclusions are hard to review and tend to outlive their reason.',
          'Move exceptions to a group with an owner and regular access reviews.', p, 'plan-conditional-access');
      }
      if (live && p.asksMfa && !p.enforcesMfa) {
        add('Low', 'CA-05', 'MFA is only one of several options', 'The policy uses "Require one of the selected controls", so a user can pass without MFA.',
          'Confirm the other controls are strong enough on their own.', p, 'concept-conditional-access-grant');
      }
      if (live && p.allUsers && p.exclude.roles.length) {
        add('High', 'CA-06', 'Administrator roles are excluded', `${plural(p.exclude.roles.length, 'role')} skip this policy.`,
          'Remove the role exclusion unless a stronger policy covers those administrators.', p, 'policy-admin-phish-resistant-mfa');
      }
      const people = p.include.users.filter(u => u !== 'None').length + p.include.groups.length + p.include.roles.length + (p.include.guests ? 1 : 0);
      const targets = p.apps.filter(a => a !== 'None').length + p.actions.length + (p.appFilter ? 1 : 0) +
        list((p.raw.conditions.applications || {}).includeAuthenticationContextClassReferences).length;
      if (appliesToPeople(p) && (!people || !targets)) {
        add('Low', 'CA-07', `Policy has no ${people ? 'resources' : 'users'}`, 'It does not apply to any sign-in, but can look like protection in a list.',
          'Give it a scope, or turn it off and remove it.', p, 'concept-conditional-access-policies');
      }
      const lost = references(p).filter(ref => (data.names.get(id(ref)) || {}).missing);
      if (lost.length) {
        add('Low', 'CA-08', `${plural(lost.length, 'reference')} could not be found`, 'The policy names users, groups or resources that no longer exist or could not be read.',
          'Check the policy and remove references to deleted objects.', p, 'plan-conditional-access');
      }
      const age = p.created ? Math.floor((now - new Date(p.created)) / DAY) : 0;
      if (p.state === 'Report-only' && p.owner !== 'Microsoft' && age > 30) {
        add('Low', 'CA-09', `Report-only, created ${age} days ago`, 'Report-only policies record results but do not protect sign-ins.',
          'Review the impact, then turn it on or remove it.', p, 'concept-conditional-access-report-only');
      }
    }

    for (const item of managed(data, options)) {
      if (item.policy.state !== 'Report-only' || !item.date) continue;
      add(item.days <= 0 ? 'High' : 'Medium', 'CA-10', item.days <= 0 ? 'Microsoft could turn this on at any time' : `Microsoft could turn this on in about ${plural(item.days, 'day')}`,
        'Microsoft-managed policies do not stay in report-only mode. The date is an estimate based on the creation date.',
        'Review the impact and choose On or Off. Check Message center for the real date.', item.policy, 'managed-policies');
    }
    for (const [a, b] of overlaps(active)) {
      add('Info', 'CA-11', `Same purpose as "${b.name}"`, `Both policies look like "${a.purpose}".`,
        'Compare their users, resources and exclusions before you merge or remove either one.', a, 'plan-conditional-access');
      out[out.length - 1].other = b;
    }
    for (const goal of coverage(data.policies)) {
      if (goal.status === 'In place') continue;
      const level = goal.license || goal.id === 'devices' ? 'Low' : goal.status === 'Partial' ? 'Medium' : 'High';
      add(level, 'CA-12', `${goal.title}: ${goal.status.toLowerCase()}`, goal.why + (goal.license ? ` Needs ${goal.license}.` : ''),
        goal.status === 'Report-only' ? 'Review the report-only results, then turn the policy on.' : 'Follow the linked Microsoft guidance. Start in report-only mode.', null, goal.url.slice(LEARN.length));
    }
    return out.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.code.localeCompare(b.code));
  }

  function overlaps(policies) {
    const pairs = [], skip = ['Other', 'Block access', 'Managed devices', 'Workload access'];
    policies.forEach((a, i) => policies.slice(i + 1).forEach(b => {
      if (a.purpose === b.purpose && !skip.includes(a.purpose)) pairs.push([a, b]);
    }));
    return pairs;
  }

  // ---------- Microsoft-managed policies ----------

  function managed(data, { emergency, now }) {
    return data.policies.filter(p => p.owner !== 'You').map(p => {
      const excluded = directlyExcluded(p);
      const date = p.owner === 'Microsoft' && p.state === 'Report-only' && p.created ? new Date(new Date(p.created).getTime() + 30 * DAY) : null;
      const days = date ? Math.ceil((date - now) / DAY) : null;
      const safe = !appliesToPeople(p) ? 'Not applicable' : emergency.length ? (emergency.every(e => excluded.has(id(e))) ? 'Yes' : 'No') : 'Not checked';
      const similar = data.policies.filter(o => o !== p && o.purpose === p.purpose && !['Other', 'Block access'].includes(p.purpose));
      const replaced = similar.some(o => o.state === 'On');
      const next = p.owner === 'Template' ? 'Check "Created by" in the admin center to see who owns it.'
        : safe === 'No' && p.state !== 'Off' ? 'Exclude your emergency access accounts first.'
        : p.state === 'Report-only' ? (replaced ? 'Compare it with your own policy, then choose On or Off.' : 'Review the impact, then choose On or Off.')
        : p.state === 'Off' ? (replaced ? 'Confirm your own policy covers the same people and resources.' : 'No similar policy is on. Confirm this gap is intended.')
        : 'Watch sign-ins and review the exclusions regularly.';
      return { policy: p, date, days, safe, similar, next };
    });
  }

  // ---------- Names and plain-language summaries ----------

  function references(p) {
    return [...p.include.users, ...p.include.groups, ...p.include.roles, ...p.exclude.users, ...p.exclude.groups, ...p.exclude.roles,
      ...p.apps, ...p.excludedApps, ...p.locations, ...p.excludedLocations].filter(ref => !KEYWORDS[ref]);
  }

  /** Turns IDs into names. With masking on, gives stable labels such as "Group 2" instead. */
  function namer(data, mask) {
    const labels = new Map(), counts = {};
    const label = (kind, key) => {
      if (!labels.has(key)) { counts[kind] = (counts[kind] || 0) + 1; labels.set(key, `${kind} ${counts[kind]}`); }
      return labels.get(key);
    };
    data.policies.forEach(p => label('Policy', 'policy:' + p.id));
    return {
      policy: p => (mask ? label('Policy', 'policy:' + p.id) : p.name),
      ref: (value, kind) => {
        if (value === 'All' && kind === 'User') return 'All users';
        if (value === 'All' && kind === 'Resource') return 'All resources';
        if (KEYWORDS[value]) return KEYWORDS[value];
        if (mask && kind !== 'Role') return label(kind, id(value));
        const known = data.names.get(id(value));
        return known && known.name ? known.name : known && known.missing ? `Not found (${value})` : value;
      },
    };
  }

  /** Who, what, when and result for one policy, each with its exceptions. */
  function describe(p, names) {
    const many = (values, kind) => values.map(v => names.ref(v, kind));
    const who = [...many(p.include.users, 'User'), ...many(p.include.groups, 'Group'), ...many(p.include.roles, 'Role')];
    if (p.include.guests) who.push('Guests and external users');
    if (p.workloads.length) who.push(p.workloads.includes('ServicePrincipalsInMyTenant') ? 'All service principals you own' : plural(p.workloads.length, 'service principal'));
    const whoNot = [...many(p.exclude.users, 'User'), ...many(p.exclude.groups, 'Group'), ...many(p.exclude.roles, 'Role')];
    if (p.exclude.guests && !p.exclude.users.includes('GuestsOrExternalUsers')) whoNot.push('Guests and external users');
    const what = [...many(p.apps, 'Resource'), ...many(p.actions, 'Action')];
    if (p.appFilter) what.push('Resources matching a filter');
    const when = [];
    const risk = (label, levels) => levels.length && when.push(`${label}: ${levels.join(', ')}`);
    risk('Sign-in risk', p.signInRisk); risk('User risk', p.userRisk); risk('Workload risk', p.workloadRisk); risk('Agent risk', p.agentRisk); risk('Insider risk', p.insiderRisk);
    if (p.legacyOnly) when.push('Legacy authentication clients');
    else if (p.clients.length && !p.clients.includes('all')) when.push(`Clients: ${p.clients.join(', ')}`);
    if (p.flows.includes('deviceCodeFlow')) when.push('Device code flow');
    if (p.flows.includes('authenticationTransfer')) when.push('Authentication transfer');
    if (p.platforms.length && !p.platforms.includes('all')) when.push(`Platforms: ${p.platforms.join(', ')}`);
    if (p.locations.length && !p.locations.includes('All')) when.push(`From: ${many(p.locations, 'Location').join(', ')}`);
    if (p.deviceFilter) when.push('Devices matching a filter');
    const then = p.controls.map(c => CONTROLS[c] || c);
    if (p.strength) then.push(`Require strength: ${p.strength.displayName || 'custom'}`);
    if (p.custom.length) then.push('Custom control');
    if (p.terms.length) then.push('Accept terms of use');
    const session = p.raw.sessionControls || {}, extra = [];
    const frequency = session.signInFrequency;
    if (frequency && frequency.isEnabled !== false) extra.push(frequency.frequencyInterval === 'everyTime' ? 'Sign in every time' : `Sign in every ${plural(frequency.value, String(frequency.type).replace(/s$/, ''))}`);
    if (session.persistentBrowser && session.persistentBrowser.isEnabled !== false) extra.push(`Persistent browser: ${session.persistentBrowser.mode}`);
    if (session.cloudAppSecurity && session.cloudAppSecurity.isEnabled !== false) extra.push('Defender for Cloud Apps control');
    if (session.applicationEnforcedRestrictions && session.applicationEnforcedRestrictions.isEnabled !== false) extra.push('App enforced restrictions');
    if (session.secureSignInSession && session.secureSignInSession.isEnabled !== false) extra.push('Token protection');
    if (session.disableResilienceDefaults) extra.push('Resilience defaults off');
    if (!then.length && !extra.length) extra.push('Other session control');
    return [
      { label: 'Who', items: who.length ? who : ['Nobody'], except: whoNot },
      { label: 'What', items: what.length ? what : [p.raw.conditions.applications ? 'Nothing selected' : 'All resources'], except: many(p.excludedApps, 'Resource') },
      { label: 'When', items: when.length ? when : ['Any sign-in'], except: [...many(p.excludedLocations, 'Location'), ...p.excludedPlatforms] },
      { label: 'Then', items: [...(then.length > 1 ? [`${then.join(p.operator === 'AND' ? ' and ' : ' or ')}`] : then), ...extra], except: [] },
    ];
  }

  /** Users and groups that policies exclude, most often first. Likely emergency access candidates. */
  function commonExclusions(data) {
    const counts = new Map();
    for (const p of data.policies) {
      for (const [kind, values] of [['User', p.exclude.users], ['Group', p.exclude.groups]]) {
        for (const value of values.filter(v => !KEYWORDS[v])) {
          const entry = counts.get(id(value)) || { id: value, kind, count: 0 };
          entry.count += 1; counts.set(id(value), entry);
        }
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count);
  }

  /** What changed between two exports, matched by policy ID. Findings are compared by level, code and policy. */
  function compare(before, after, options = {}, mask = false) {
    const oldNames = namer(before, false), newNames = namer(after, false), shown = namer(after, mask);
    const old = new Map(before.policies.map(p => [p.id, p])), current = new Set(after.policies.map(p => p.id));
    const flat = (p, names) => describe(p, names).flatMap(part => [...part.items.map(i => `${part.label}: ${i}`), ...part.except.map(i => `${part.label} except: ${i}`)]);
    const visible = p => flat(p, shown);
    const changed = [];
    for (const p of after.policies) {
      const was = old.get(p.id);
      if (!was) continue;
      const a = flat(was, oldNames), b = flat(p, newNames), display = visible(p);
      const added = b.map((line, i) => (a.includes(line) ? null : display[i])).filter(Boolean);
      const removed = a.filter(line => !b.includes(line)).map(line => (mask ? line.split(':')[0] + ': one entry' : line));
      if (was.state !== p.state || added.length || removed.length || (was.name !== p.name)) {
        changed.push({ policy: shown.policy(p), stateBefore: was.state, state: p.state, renamed: was.name !== p.name, added, removed });
      }
    }
    const key = f => `${f.level}|${f.code}|${f.policyId || f.title.split(':')[0]}|${f.other ? f.other.id : ''}`;
    // The old export is judged on its own date, so a deadline that passed since then counts as new.
    const then = before.exportedAt ? new Date(before.exportedAt) : options.now;
    const was = analyze(before, { ...options, now: then }).findings, is = analyze(after, options).findings;
    const wasKeys = new Set(was.map(key)), isKeys = new Set(is.map(key));
    return {
      added: after.policies.filter(p => !old.has(p.id)).map(p => ({ policy: shown.policy(p), state: p.state, owner: p.owner, purpose: p.purpose })),
      removed: before.policies.filter(p => !current.has(p.id)).map((p, i) => ({ policy: mask ? `Removed policy ${i + 1}` : p.name, state: p.state, purpose: p.purpose })),
      changed, newFindings: is.filter(f => !wasKeys.has(key(f))), resolvedFindings: was.filter(f => !isKeys.has(key(f))).map(f => ({ level: f.level, code: f.code, title: f.other ? 'Same purpose as another policy' : f.title })),
    };
  }

  function analyze(data, { emergency = [], now = new Date() } = {}) {
    const options = { emergency, now };
    return { coverage: coverage(data.policies), findings: findings(data, options), managed: managed(data, options) };
  }

  return { read, analyze, compare, namer, describe, commonExclusions, plural, LEVELS };
})();
if (typeof module !== 'undefined') module.exports = Engine;
