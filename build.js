// Developers only: joins src/ into one HTML file and locks it with a content hash.
// Run "node build.js" after a change, or "node build.js --check" to confirm the file is current.
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
const target = path.join(__dirname, 'ConditionalAccessAnalyzer.html');
const sample = JSON.stringify(JSON.parse(read('tests/sample-export.json')));
const script = '\n' + [...['engine', 'pptx', 'reports'].map(name => read(`src/${name}.js`)), `const SAMPLE = ${sample};\n`, read('src/app.js')].join('\n');
const style = '\n' + read('src/style.css');
if (/<\/(script|style)/i.test(script + style)) throw new Error('Source must not contain a closing script or style tag.');
const hash = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const policy = `default-src 'none'; script-src ${hash(script)}; style-src ${hash(style)}; connect-src 'none'; base-uri 'none'; form-action 'none'`;
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Conditional Access Analyzer</title>
<style>${style}</style>
</head>
<body>
<div id="app"></div>
<noscript>This page needs JavaScript.</noscript>
<script>${script}</script>
</body>
</html>
`;
if (process.argv.includes('--check')) {
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== html) { console.error('ConditionalAccessAnalyzer.html is out of date. Run: node build.js'); process.exit(1); }
  console.log('ConditionalAccessAnalyzer.html matches src/.');
} else { fs.writeFileSync(target, html); console.log(`Built ConditionalAccessAnalyzer.html (${Math.round(html.length / 1024)} KB)`); }
