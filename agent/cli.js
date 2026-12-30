#!/usr/bin/env node
// Command line for scheduled runs and pipelines. Local files only: no network calls.
const fs = require('node:fs');
globalThis.Engine = require('../src/engine.js'); globalThis.Pptx = require('../src/pptx.js');
const Reports = require('../src/reports.js'), summary = require('./summary.js');

const HELP = `Usage: node agent/cli.js <export.json> [options]

  --compare <file>      Compare with an earlier export
  --emergency <id,...>  Object IDs of emergency access accounts or groups
  --show-names          Show real names in the output (hidden by default)
  --pptx <file>         Save a PowerPoint deck
  --csv <file>          Save findings as CSV
  --fail-on <level>     Exit with code 2 at this level or above: High, Medium or Low.
                        With --compare, only new findings count
  --who <label>         Show the real name behind a label, such as "Policy 3"

Prints JSON. Exit codes: 0 ok, 1 error, 2 findings at the chosen level.`;

function parse(args) {
  const options = { emergency: '' }, valued = ['compare', 'emergency', 'pptx', 'csv', 'fail-on', 'who'];
  for (let i = 0; i < args.length; i++) {
    const name = args[i].startsWith('--') ? args[i].slice(2) : null;
    if (!name) { if (options.file) throw new Error(`Unexpected value: ${args[i]}`); options.file = args[i]; }
    else if (valued.includes(name)) { if (args[i + 1] === undefined) throw new Error(`--${name} needs a value`); options[name] = args[++i]; }
    else if (name === 'show-names' || name === 'help') options[name] = true;
    else throw new Error(`Unknown option: --${name}`);
  }
  return options;
}

try {
  const options = parse(process.argv.slice(2));
  if (options.help || !options.file) { console.log(HELP); process.exit(options.help ? 0 : 1); }
  const levels = ['High', 'Medium', 'Low'], limit = options['fail-on'] ? levels.indexOf(options['fail-on']) : -1;
  if (options['fail-on'] && limit < 0) throw new Error('--fail-on must be High, Medium or Low');
  const now = new Date(), emergency = options.emergency.split(',').map(s => s.trim()).filter(Boolean), mask = !options['show-names'];
  const data = summary.load(options.file), result = Engine.analyze(data, { emergency, now }), names = Engine.namer(data, mask);
  if (options.who) {
    const labels = Engine.namer(data, true), found = data.policies.find(p => labels.policy(p) === options.who);
    if (!found) throw new Error(`No policy is labelled "${options.who}"`);
    console.log(found.name); process.exit(0);
  }
  if (options.pptx) fs.writeFileSync(options.pptx, Reports.deck(data, result, names, now));
  if (options.csv) fs.writeFileSync(options.csv, Reports.csv(result, names));
  const output = { ...summary.overview(data, result), findings: result.findings.map(f => summary.finding(f, names)), managed: summary.managed(result, names) };
  let judged = result.findings;
  if (options.compare) {
    const change = Engine.compare(summary.load(options.compare), data, { emergency, now }, mask);
    judged = change.newFindings;
    output.changes = { ...change, newFindings: change.newFindings.map(f => summary.finding(f, names)) };
  }
  console.log(JSON.stringify(output, null, 2));
  process.exitCode = limit >= 0 && judged.some(f => levels.indexOf(f.level) >= 0 && levels.indexOf(f.level) <= limit) ? 2 : 0;
} catch (error) { console.error(`Error: ${error.message}`); process.exitCode = 1; }
