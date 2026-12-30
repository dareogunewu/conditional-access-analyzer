const test = require('node:test'), assert = require('node:assert/strict');
const Engine = require('../src/engine.js'), sample = require('./sample-export.json');
const now = new Date('2026-12-30T09:00:00Z'), emergency = ['a0000000-0000-4000-8000-000000000001'];
const base = { id: '1', displayName: 'P', state: 'enabled', conditions: { users: { includeUsers: ['All'] }, applications: { includeApplications: ['All'] }, clientAppTypes: ['all'] }, grantControls: { operator: 'OR', builtInControls: ['mfa'] } };
const make = change => { const p = structuredClone(base); change(p); return p; };
const run = (policies, options = {}) => Engine.analyze(Engine.read({ policies }), { now, ...options });
const status = (result, id) => result.coverage.find(c => c.id === id).status;
const codes = result => result.findings.map(f => f.code);

test('sample gives the expected coverage', () => {
  const result = Engine.analyze(Engine.read(sample), { now, emergency });
  assert.deepEqual(Object.fromEntries(result.coverage.map(c => [c.id, c.status])), {
    'mfa-all': 'Partial', admins: 'Partial', legacy: 'In place', 'device-code': 'Report-only', registration: 'Missing',
    'sign-in-risk': 'Report-only', 'user-risk': 'Missing', devices: 'Partial' });
});
test('a complete MFA policy is in place', () => assert.equal(status(run([base]), 'mfa-all'), 'In place'));
test('report-only and off policies do not count as protection', () => {
  assert.equal(status(run([make(p => { p.state = 'enabledForReportingButNotEnforced'; })]), 'mfa-all'), 'Report-only');
  assert.equal(status(run([make(p => { p.state = 'disabled'; })]), 'mfa-all'), 'Missing');
});
test('MFA as one of several options is not enforced MFA', () => {
  const p = make(p => { p.grantControls.builtInControls = ['mfa', 'compliantDevice']; });
  assert.equal(status(run([p]), 'mfa-all'), 'Missing'); assert.ok(codes(run([p])).includes('CA-05'));
  p.grantControls.operator = 'AND'; assert.equal(status(run([p]), 'mfa-all'), 'In place');
});
test('MFA only for risky sign-ins is not MFA for all users', () => assert.equal(status(run([make(p => { p.conditions.signInRiskLevels = ['high']; })]), 'mfa-all'), 'Missing'));
test('exclusions make coverage partial', () => {
  for (const change of [p => { p.conditions.applications.excludeApplications = ['x']; }, p => { p.conditions.locations = { includeLocations: ['All'], excludeLocations: ['AllTrusted'] }; },
    p => { p.conditions.users.excludeRoles = ['r']; }, p => { p.conditions.users.excludeGuestsOrExternalUsers = { guestOrExternalUserTypes: 'internalGuest' }; }]) assert.equal(status(run([make(change)]), 'mfa-all'), 'Partial');
});
test('administrators need a phishing-resistant strength', () => {
  const admin = make(p => { p.conditions.users = { includeRoles: ['62e90394-69f5-4237-9190-012177145e10'] }; });
  assert.equal(status(run([admin]), 'admins'), 'Partial');
  admin.grantControls = { operator: 'OR', builtInControls: [], authenticationStrength: { id: '00000000-0000-0000-0000-000000000004' } };
  assert.equal(status(run([admin]), 'admins'), 'In place');
  admin.grantControls.authenticationStrength = { id: 'custom', allowedCombinations: ['fido2', 'password,sms'] };
  assert.equal(status(run([admin]), 'admins'), 'Partial');
});
test('both legacy client types are needed', () => {
  const p = make(p => { p.grantControls.builtInControls = ['block']; p.conditions.clientAppTypes = ['other']; });
  assert.equal(status(run([p]), 'legacy'), 'Partial');
  p.conditions.clientAppTypes = ['exchangeActiveSync', 'other']; assert.equal(status(run([p]), 'legacy'), 'In place');
});
test('emergency access is checked against the IDs given, in any letter case', () => {
  const p = make(p => { p.conditions.users.excludeUsers = ['ABC']; });
  assert.ok(!codes(run([p], { emergency: ['abc'] })).includes('CA-01')); assert.ok(codes(run([p], { emergency: ['other'] })).includes('CA-01'));
  assert.ok(codes(run([base])).includes('CA-01'));
});
test('Microsoft-managed dates and next steps', () => {
  const { managed } = Engine.analyze(Engine.read(sample), { now, emergency }), by = text => managed.find(m => m.policy.name.includes(text));
  assert.equal(by('device code').date.toISOString().slice(0, 10), '2026-12-12'); assert.ok(by('device code').days <= 0);
  assert.equal(by('Multifactor').days, 18); assert.equal(by('Multifactor').safe, 'No'); assert.match(by('Multifactor').next, /emergency/);
  assert.equal(by('Block legacy').date, null); assert.equal(by('Protect security').policy.owner, 'Template');
});
test('masking hides names but keeps roles and keywords', () => {
  const data = Engine.read(sample), names = Engine.namer(data, true);
  const text = JSON.stringify(data.policies.map(p => [names.policy(p), Engine.describe(p, names)]));
  for (const secret of ['Emergency access 1', 'Service accounts', 'Payroll', 'Head office', 'Microsoft-managed']) assert.ok(!text.includes(secret), secret);
  assert.ok(text.includes('Global Administrator')); assert.ok(!/[a-f]0000000-0000-4000/.test(text));
});
test('built file uses no network or eval', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ConditionalAccessAnalyzer.html'), 'utf8');
  assert.match(html, /connect-src 'none'/); assert.ok(!/unsafe-|fetch\(|XMLHttpRequest|WebSocket|innerHTML|eval\(/.test(html));
});
test('accepts raw Graph lists and refuses other files', () => {
  assert.equal(Engine.read({ value: [base] }).policies.length, 1); assert.equal(Engine.read([base]).policies.length, 1);
  for (const bad of [null, {}, { policies: [] }, { policies: [{ id: 1 }] }, 'text']) assert.throws(() => Engine.read(bad));
});
