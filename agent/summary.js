// Plain objects shared by the command line and the MCP server.
const fs = require('node:fs');
const Engine = require('../src/engine.js');
const day = value => (value ? new Date(value).toISOString().slice(0, 10) : null);

function load(file) {
  let json;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (error) { throw new Error(error.code === 'ENOENT' ? `File not found: ${file}` : `Could not read ${file} as JSON`); }
  return Engine.read(json);
}
const overview = (data, result) => ({
  exportedAt: data.exportedAt || null,
  policies: { total: data.policies.length, on: data.policies.filter(p => p.state === 'On').length, reportOnly: data.policies.filter(p => p.state === 'Report-only').length, off: data.policies.filter(p => p.state === 'Off').length },
  coverage: result.coverage.map(c => ({ goal: c.title, status: c.status, limits: [...new Set(c.matches.filter(m => m.policy.state === 'On').flatMap(m => m.limits))], license: c.license || null, guidance: c.url })),
  findingCounts: Object.fromEntries(Engine.LEVELS.map(level => [level, result.findings.filter(f => f.level === level).length])),
});
const finding = (f, names) => ({ level: f.level, code: f.code, policy: f.policy ? names.policy(f.policy) : 'Whole tenant', title: f.other ? `Same purpose as ${names.policy(f.other)}` : f.title,
  detail: f.other ? `Both look like "${f.policy.purpose}".` : f.detail, action: f.action, guidance: f.url });
const managed = (result, names) => result.managed.map(m => ({ policy: names.policy(m.policy), source: m.policy.owner, purpose: m.policy.purpose, state: m.policy.state, created: day(m.policy.created),
  estimatedEnableDate: day(m.date), estimatedDaysLeft: m.days, emergencyAccessExcluded: m.safe, similar: m.similar.map(s => `${names.policy(s)} (${s.state})`), next: m.next }));
const policy = (p, result, names) => ({ policy: names.policy(p), state: p.state, source: p.owner, purpose: p.purpose, created: day(p.created), rules: Engine.describe(p, names), findings: result.findings.filter(f => f.policy === p).map(f => finding(f, names)) });
module.exports = { load, overview, finding, managed, policy };
