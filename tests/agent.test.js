const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const Engine = require('../src/engine.js'), sample = require('./sample-export.json');
const root = path.join(__dirname, '..'), file = path.join(__dirname, 'sample-export.json'), emergency = 'a0000000-0000-4000-8000-000000000001';
const cli = (...args) => spawnSync(process.execPath, [path.join(root, 'agent/cli.js'), ...args], { encoding: 'utf8' });
const edited = change => { const copy = structuredClone(sample); change(copy); return copy; };

test('compare finds added, removed and changed policies', () => {
  const after = edited(e => { e.policies[0].conditions.users.excludeUsers.push('b0000000-0000-4000-8000-000000000001'); e.policies[1].state = 'disabled'; e.policies.splice(4, 1); e.policies.push({ ...structuredClone(e.policies[0]), id: 'new', displayName: 'New one' }); });
  const change = Engine.compare(Engine.read(sample), Engine.read(after), { now: new Date('2026-12-30') });
  assert.deepEqual(change.added.map(p => p.policy), ['New one']); assert.equal(change.removed[0].policy, 'Payroll: sign in again every hour');
  assert.ok(change.changed.some(c => c.added.includes('Who except: Payroll team'))); assert.ok(change.changed.some(c => c.stateBefore === 'On' && c.state === 'Off'));
  assert.ok(change.newFindings.some(f => f.title.startsWith('Legacy authentication blocked')));
});
test('a deadline that passes between runs is a new finding', () => {
  const change = Engine.compare(Engine.read(sample), Engine.read(sample), { now: new Date('2027-01-20') });
  assert.ok(change.newFindings.some(f => f.level === 'High' && f.code === 'CA-10' && f.policy.name.includes('Multifactor')));
});
test('masked compare leaks no names', () => {
  const after = edited(e => { e.policies[0].conditions.users.excludeGroups = []; e.policies.splice(4, 1); });
  const { newFindings, ...text } = Engine.compare(Engine.read(sample), Engine.read(after), { now: new Date('2026-12-30') }, true);
  assert.ok(!/Payroll|Service accounts|Require MFA for all|0000-4000/.test(JSON.stringify(text)), JSON.stringify(text));
});
test('command line hides names, saves files and sets exit codes', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-')), deck = path.join(folder, 'a.pptx');
  const run = cli(file, '--emergency', emergency, '--pptx', deck, '--fail-on', 'High');
  assert.equal(run.status, 2, run.stderr); assert.ok(!/Payroll|Head office|Emergency access 1/.test(run.stdout)); assert.equal(fs.readFileSync(deck).subarray(0, 2).toString(), 'PK');
  const today = path.join(folder, 'today.json'); fs.writeFileSync(today, JSON.stringify({ ...sample, exportedAt: new Date().toISOString() }));
  assert.equal(cli(today, '--compare', today, '--fail-on', 'Low').status, 0); assert.match(cli(file, '--show-names').stdout, /Payroll|Require MFA/);
  assert.equal(cli(file, '--who', 'Policy 1').stdout.trim(), 'Administrators need MFA'); assert.equal(cli('missing.json').status, 1); assert.equal(cli(file, '--delete').status, 1);
  fs.rmSync(folder, { recursive: true });
});
test('MCP server answers, stays read-only and hides names', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-')); fs.copyFileSync(file, path.join(folder, 'conditional-access-export-1.json'));
  const call = (id, name, args = {}) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  const input = [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    call(3, 'get_overview'), call(4, 'list_findings', { level: 'High' }), call(5, 'get_policy', { policy: 'Policy 1' }), call(6, 'list_managed_policies'), call(7, 'compare_with_previous'),
    call(8, 'get_policy', { policy: '../../etc/passwd' }), call(9, 'list_findings', { level: 'x' }), call(10, 'delete_policy'), call(11, 'list_policies', { path: '/' })].map(m => JSON.stringify(m)).join('\n') + '\nnot json\n';
  const run = spawnSync(process.execPath, [path.join(root, 'agent/mcp-server.js'), folder, '--emergency', emergency], { input, encoding: 'utf8' });
  const replies = run.stdout.trim().split('\n').map(JSON.parse), by = id => replies.find(r => r.id === id);
  assert.equal(by(1).result.serverInfo.name, 'conditional-access-analyzer'); assert.equal(by(2).result.tools.length, 6);
  assert.ok(by(2).result.tools.every(t => t.annotations.readOnlyHint && /^(get|list|compare)_/.test(t.name)));
  assert.equal(JSON.parse(by(3).result.content[0].text).namesHidden, true); assert.ok(JSON.parse(by(4).result.content[0].text).every(f => f.level === 'High')); assert.equal(JSON.parse(by(5).result.content[0].text).policy, 'Policy 1');
  for (const id of [8, 9, 11]) assert.equal(by(id).result.isError, true); assert.ok(by(10).error); assert.equal(by(null).error.code, -32700);
  assert.ok(!/Payroll|Head office|Emergency access 1|Service accounts|0000-4000/.test(run.stdout)); fs.rmSync(folder, { recursive: true });
});
