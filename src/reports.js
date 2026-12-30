// Turns results into a slide deck and a CSV file.
const Reports = (() => {
  'use strict';
  const INK = '1B2A41', MUTED = '5B6B82', TEAL = '0E7C6B', AMBER = '9A5A0B', RED = 'B3261E', BLUE = '2459B0', LINE = 'D5DCE6', PANEL = 'F3F6FA';
  const TONE = { 'In place': TEAL, On: TEAL, Partial: AMBER, 'Report-only': BLUE, Missing: RED, Off: MUTED, High: RED, Medium: AMBER, Low: BLUE, Info: MUTED };
  const short = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);
  const date = value => new Date(value).toISOString().slice(0, 10);
  const pages = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
  const some = (items, max, length) => [...items.slice(0, max).map(i => short(i, length)), ...(items.length > max ? [`+ ${items.length - max} more`] : [])];

  function heading(title, note) {
    return [
      { x: 40, y: 26, w: 880, h: 36, title: true, anchor: 'ctr', lines: [{ text: short(title, 70), size: 24, bold: true, color: INK }] },
      ...(note ? [{ x: 40, y: 64, w: 880, h: 22, lines: [{ text: note, size: 13, color: MUTED }] }] : []),
    ];
  }

  /** rows: [[text, ...]]; columns: [{ title, x, w }] */
  function table(columns, rows, top, height) {
    const shapes = columns.map(c => ({ x: c.x, y: top, w: c.w, h: 20, lines: [{ text: c.title, size: 12, bold: true, color: MUTED }] }));
    rows.forEach((row, r) => {
      const y = top + 24 + r * height;
      shapes.push({ x: 40, y, w: 880, h: 0.75, fill: LINE });
      row.forEach((cell, i) => shapes.push({ x: columns[i].x, y: y + 5, w: columns[i].w - 10, h: height - 8, lines: [{ text: cell, size: 13, color: TONE[cell] || INK, bold: Boolean(TONE[cell]) || i === 0 }] }));
    });
    return shapes;
  }

  function deck(data, result, names, now) {
    const count = state => data.policies.filter(p => p.state === state).length;
    const inPlace = result.coverage.filter(c => c.status === 'In place').length, high = result.findings.filter(f => f.level === 'High').length;
    const slides = [{ background: '0B1322', shapes: [
      { x: 60, y: 150, w: 840, h: 60, title: true, anchor: 'b', lines: [{ text: 'Conditional Access review', size: 40, bold: true, color: 'FFFFFF' }] },
      { x: 60, y: 218, w: 840, h: 30, lines: [{ text: `Policies exported ${data.exportedAt ? date(data.exportedAt) : 'on an unknown date'}. Report created ${date(now)}.`, size: 16, color: 'B8C6DA' }] },
      ...[[data.policies.length, 'policies'], [count('On'), 'on'], [`${inPlace} of ${result.coverage.length}`, 'baseline goals in place'], [high, 'high findings']].map(([n, label], i) => (
        { x: 60 + i * 210, y: 330, w: 200, h: 90, lines: [{ text: String(n), size: 32, bold: true, color: '3FD0B4', gap: 0 }, { text: label, size: 14, color: 'B8C6DA' }] })),
    ] }];
    slides.push({ shapes: [...heading('Baseline coverage', 'Only policies that are on count as protection.'),
      ...table([{ title: 'Goal', x: 40, w: 330 }, { title: 'Status', x: 370, w: 120 }, { title: 'Why it matters', x: 490, w: 430 }], result.coverage.map(c => [c.title, c.status, c.why]), 98, 48)] });
    pages(result.findings.filter(f => f.level !== 'Info'), 8).forEach((group, i, all) => slides.push({ shapes: [
      ...heading('Findings' + (all.length > 1 ? ` (${i + 1} of ${all.length})` : ''), 'Most serious first.'),
      ...table([{ title: 'Level', x: 40, w: 80 }, { title: 'Finding', x: 120, w: 330 }, { title: 'Policy', x: 450, w: 470 }], group.map(f => [f.level, short(f.title, 80), f.policy ? short(names.policy(f.policy), 110) : 'Whole tenant']), 98, 48)] }));
    pages(result.managed, 7).forEach((group, i, all) => slides.push({ shapes: [
      ...heading('Policies from Microsoft or a template' + (all.length > 1 ? ` (${i + 1} of ${all.length})` : ''), 'Dates are estimates: creation date plus 30 days. Check Message center.'),
      ...table([{ title: 'Policy', x: 40, w: 330 }, { title: 'State', x: 370, w: 100 }, { title: 'Could turn on', x: 470, w: 110 }, { title: 'Next step', x: 580, w: 340 }],
        group.map(m => [short(names.policy(m.policy), 75), m.policy.state, m.date ? date(m.date) : '-', m.next]), 98, 54)] }));
    for (const p of data.policies) {
      const own = result.findings.filter(f => f.policy === p && f.level !== 'Info');
      slides.push({ shapes: [
        ...heading(names.policy(p)),
        { x: 40, y: 66, w: 880, h: 22, lines: [{ text: p.state, size: 14, bold: true, color: TONE[p.state] || INK }] },
        ...Engine.describe(p, names).flatMap((part, i) => {
          const x = 40 + i * 223;
          return [{ x, y: 100, w: 211, h: 210, fill: PANEL, line: LINE, pad: 12, lines: [
            { text: part.label, size: 13, bold: true, color: TEAL, gap: 6 }, ...some(part.items, 4, 62).map(text => ({ text, size: 15, bold: true })),
            ...(part.except.length ? [{ text: 'Except', size: 13, bold: true, color: AMBER, gap: 2 }, ...some(part.except, 4, 46).map(text => ({ text, size: 13, color: AMBER }))] : [])] }];
        }),
        { x: 40, y: 326, w: 880, h: 180, lines: [{ text: own.length ? 'Findings' : 'No findings for this policy', size: 14, bold: true, color: own.length ? INK : MUTED, gap: 5 },
          ...own.slice(0, 5).map(f => ({ text: `${f.level}: ${f.title}. ${f.action}`, size: 13, color: TONE[f.level] }))] },
      ] });
    }
    return Pptx.write(slides);
  }

  /** Quotes every cell. A leading = + - or @ gets an apostrophe so a spreadsheet will not run it. */
  function csv(result, names) {
    const cell = value => { const text = String(value); return `"${(/^[\s]*[=+\-@]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`; };
    const rows = result.findings.map(f => [f.level, f.code, f.policy ? names.policy(f.policy) : 'Whole tenant', f.other ? `Same purpose as "${names.policy(f.other)}"` : f.title, f.detail, f.action, f.url]);
    return '\uFEFF' + [['Level', 'Code', 'Policy', 'Finding', 'Detail', 'Action', 'Guidance'], ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }
  return { deck, csv };
})();
if (typeof module !== 'undefined') module.exports = Reports;
