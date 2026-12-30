// Interface. All policy text is added with textContent, never as HTML.
(() => {
  'use strict';
  const MAX_BYTES = 50 * 1024 * 1024;
  const view = { data: null, tab: 'Overview', mask: false, emergency: new Set(), sample: false, level: 'All', search: '', open: '' };
  const root = document.getElementById('app');
  let result = null, names = null;

  function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key in node && key !== 'list') node[key] = value;
      else if (value !== false && value !== null) node.setAttribute(key, value);
    }
    node.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
    return node;
  }
  const slug = text => text.toLowerCase().replace(/[^a-z]+/g, '-');
  const tag = text => h('span', { className: `tag ${slug(text)}` }, text);
  const now = () => (view.sample ? new Date(view.data.exportedAt) : new Date());
  const day = value => new Date(value).toISOString().slice(0, 10);
  const guide = url => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Microsoft guidance');
  const titleOf = f => (f.other ? `Same purpose as "${names.policy(f.other)}"` : f.title);

  async function open(file) {
    if (DEMO) return; // The website never reads anyone's file.
    const status = document.getElementById('status');
    try {
      if (file.size > MAX_BYTES) throw new Error('This file is larger than 50 MB.');
      let json;
      try { json = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); } catch { throw new Error('This file is not valid JSON.'); }
      load(json, false);
    } catch (error) { if (status) status.textContent = error.message; else alertBar(error.message); }
  }
  function load(json, sample) {
    const data = Engine.read(json);
    Object.assign(view, { data, sample, tab: 'Overview', emergency: new Set(), level: 'All', search: '', open: '' });
    update();
  }
  function alertBar(text) { const bar = h('p', { className: 'alert', role: 'alert' }, text); root.prepend(bar); setTimeout(() => bar.remove(), 6000); }
  function update(focus) {
    names = Engine.namer(view.data, view.mask);
    result = Engine.analyze(view.data, { emergency: [...view.emergency], now: now() });
    render(focus);
  }
  function save(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const filePicker = (id, label, className) => h('span', {},
    h('input', { type: 'file', id, accept: '.json,application/json', className: 'hidden-input', onchange: e => { if (e.target.files[0]) open(e.target.files[0]); e.target.value = ''; } }),
    h('label', { htmlFor: id, className }, label));

  // ---------- Screens ----------

  function start() {
    root.replaceChildren(h('main', { className: 'start' },
      h('p', { className: 'brand' }, 'Conditional Access Analyzer'),
      h('h1', {}, 'See what your policies really protect'),
      h('p', { className: 'lead' }, 'Open an export to check coverage, exclusions and the policies Microsoft added. The file is read on this computer and is not uploaded.'),
      h('div', { className: 'drop' },
        filePicker('first-file', 'Open policy export', 'button primary'),
        h('button', { type: 'button', className: 'button', onclick: () => load(SAMPLE, true) }, 'Try sample data'),
        h('p', { className: 'muted' }, 'You can also drop a file here.')),
      h('p', { id: 'status', className: 'error', role: 'alert' }),
      h('p', { className: 'muted' }, 'Create the export with ', h('code', {}, 'Export-ConditionalAccess.ps1'), '.')));
  }

  function render(focus) {
    const tabs = { Overview: overview, Findings: findings, Policies: policies, 'Microsoft-managed': managed };
    const important = result.findings.filter(f => f.level !== 'Info').length;
    const counts = { Findings: important, Policies: view.data.policies.length, 'Microsoft-managed': result.managed.length };
    root.replaceChildren(
      h('header', {},
        h('div', { className: 'bar' },
          h('div', {}, h('strong', {}, 'Conditional Access Analyzer'),
            h('p', { className: 'muted' }, view.sample ? DEMO ? 'Demo with made-up data. It cannot open your files.' : 'Sample data. Everything here is made up.' : `Exported ${view.data.exportedAt ? day(view.data.exportedAt) : 'on an unknown date'}`)),
          h('div', { className: 'tools' },
            h('label', { className: 'check' }, h('input', { type: 'checkbox', id: 'mask', checked: view.mask, onchange: e => { view.mask = e.target.checked; update('mask'); } }), 'Hide names'),
            h('button', { type: 'button', className: 'button', onclick: () => save(`conditional-access-${day(now())}.csv`, Reports.csv(result, names), 'text/csv') }, 'Save CSV'),
            h('button', { type: 'button', className: 'button primary', onclick: () => save(`conditional-access-${day(now())}.pptx`, Reports.deck(view.data, result, names, now()), 'application/vnd.openxmlformats-officedocument.presentationml.presentation') }, 'Save PowerPoint'),
            DEMO ? h('a', { href: '/', className: 'button' }, 'Get the analyzer') : filePicker('next-file', 'Open another', 'button'))),
        h('nav', { 'aria-label': 'Sections' }, Object.keys(tabs).map(name => h('button', {
          type: 'button', id: `tab-${slug(name)}`, 'aria-current': view.tab === name ? 'page' : null,
          onclick: () => { view.tab = name; view.open = ''; render(`tab-${slug(name)}`); window.scrollTo(0, 0); },
        }, name, counts[name] === undefined ? null : h('span', { className: 'count' }, String(counts[name])))))),
      h('main', {}, tabs[view.tab]()));
    if (focus && document.getElementById(focus)) document.getElementById(focus).focus({ preventScroll: true });
  }

  function overview() {
    const of = state => view.data.policies.filter(p => p.state === state).length;
    const done = result.coverage.filter(c => c.status === 'In place').length;
    const candidates = Engine.commonExclusions(view.data).slice(0, 8);
    return [
      h('section', { className: 'summary' },
        h('h1', {}, `${done} of ${result.coverage.length} baseline goals are in place`),
        h('p', { className: 'lead' }, `${Engine.plural(view.data.policies.length, 'policy', 'policies')}: ${of('On')} on, ${of('Report-only')} report-only, ${of('Off')} off. Only policies that are on count as protection.`)),
      h('section', { className: 'panel' }, h('h2', {}, 'Which accounts are your emergency access?'),
        h('p', { className: 'muted' }, candidates.length ? 'These are the users and groups your policies exclude most. Select yours to check every policy.' : 'No policy excludes a user or group.'),
        h('div', { className: 'choices' }, candidates.map((c, i) => h('label', { className: 'check' },
          h('input', { type: 'checkbox', id: `emergency-${i}`, checked: view.emergency.has(c.id), onchange: e => { view.emergency[e.target.checked ? 'add' : 'delete'](c.id); update(`emergency-${i}`); } }),
          h('span', {}, names.ref(c.id, c.kind), h('small', {}, `${c.kind}, excluded ${c.count} times`.replace('1 times', 'once'))))))),
      h('section', {}, h('h2', {}, 'Baseline coverage'), h('div', { className: 'goals' }, result.coverage.map(goal => h('article', { className: `goal ${slug(goal.status)}` },
        tag(goal.status), h('h3', {}, goal.title), h('p', {}, goal.why),
        goal.matches.length ? h('ul', {}, goal.matches.map(m => h('li', {}, policyLink(m.policy), ` (${[m.policy.state.toLowerCase(), ...m.limits].join('; ')})`))) : h('p', { className: 'muted' }, 'No policy found.'),
        h('p', { className: 'foot' }, guide(goal.url), goal.license ? ` Needs ${goal.license}` : ''))))),
      h('section', {}, h('h2', {}, 'Fix first'), h('div', { className: 'stack' }, result.findings.slice(0, 5).map(finding)),
        h('button', { type: 'button', className: 'button', onclick: () => { view.tab = 'Findings'; render('tab-findings'); window.scrollTo(0, 0); } }, 'See all findings')),
    ];
  }

  function policyLink(p) {
    return h('button', { type: 'button', className: 'link', onclick: () => { view.tab = 'Policies'; view.search = ''; view.open = p.id; render(); const card = document.getElementById(`policy-${p.id}`); if (card) { card.scrollIntoView({ block: 'center' }); card.focus({ preventScroll: true }); } } }, names.policy(p));
  }
  function finding(f) {
    return h('article', { className: 'finding' }, tag(f.level), h('div', {}, h('h3', {}, titleOf(f)),
      h('p', { className: 'where' }, f.policy ? policyLink(f.policy) : 'Whole tenant'), h('p', {}, f.detail),
      h('p', {}, h('strong', {}, 'Do this: '), f.action, ' ', guide(f.url))));
  }
  function findings() {
    const shown = result.findings.filter(f => view.level === 'All' || f.level === view.level);
    return [h('h1', {}, 'Findings'),
      h('div', { className: 'filters', role: 'group', 'aria-label': 'Filter by level' }, ['All', ...Engine.LEVELS].map(level => h('button', {
        type: 'button', id: `level-${level}`, className: 'chip', 'aria-pressed': String(view.level === level), onclick: () => { view.level = level; render(`level-${level}`); },
      }, `${level} ${level === 'All' ? result.findings.length : result.findings.filter(f => f.level === level).length}`))),
      h('div', { className: 'stack' }, shown.length ? shown.map(finding) : h('p', { className: 'muted' }, 'Nothing at this level.'))];
  }

  function policies() {
    const cards = h('div', { className: 'stack' });
    const fill = () => {
      const wanted = view.search.trim().toLowerCase();
      const found = view.data.policies.filter(p => !wanted || `${names.policy(p)} ${JSON.stringify(Engine.describe(p, names))}`.toLowerCase().includes(wanted));
      cards.replaceChildren(...(found.length ? found.map(policyCard) : [h('p', { className: 'muted' }, 'No policy matches.')]));
    };
    fill();
    return [h('h1', {}, 'Policies'), h('label', { className: 'search' }, 'Search names, users, resources or controls',
      h('input', { type: 'search', value: view.search, oninput: e => { view.search = e.target.value; fill(); } })), cards];
  }
  function policyCard(p) {
    const own = result.findings.filter(f => f.policy === p);
    return h('article', { className: `policy${view.open === p.id ? ' marked' : ''}`, id: `policy-${p.id}`, tabIndex: -1 },
      h('div', { className: 'title' }, h('h2', {}, names.policy(p)), tag(p.state), p.owner === 'You' ? null : h('span', { className: 'muted' }, p.owner === 'Microsoft' ? 'Created by Microsoft' : 'Made from a template')),
      h('div', { className: 'sentence' }, Engine.describe(p, names).map(part => h('div', { className: `part ${slug(part.label)}` }, h('h3', {}, part.label),
        part.items.map(item => h('p', { className: 'item' }, item)),
        part.except.length ? h('div', { className: 'except' }, h('h4', {}, 'Except'), part.except.map(item => h('p', {}, item))) : null))),
      own.length ? h('ul', { className: 'notes' }, own.map(f => h('li', {}, tag(f.level), ` ${titleOf(f)}`))) : null);
  }

  function managed() {
    const mine = result.managed.filter(m => m.policy.owner === 'Microsoft').sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9));
    const templates = result.managed.filter(m => m.policy.owner === 'Template');
    const card = m => h('article', { className: 'managed' },
      h('div', { className: `clock${m.days !== null && m.days <= 0 ? ' due' : ''}` }, m.date
        ? [h('strong', {}, m.days <= 0 ? 'Any time' : Engine.plural(m.days, 'day')), h('span', {}, `estimated ${day(m.date)}`)]
        : [h('strong', {}, m.policy.state), h('span', {}, m.policy.owner === 'Microsoft' ? 'no countdown' : 'check the owner')]),
      h('div', {}, h('h3', {}, policyLink(m.policy)), h('p', {}, h('strong', {}, 'Next: '), m.next),
        h('dl', {}, h('dt', {}, 'State'), h('dd', {}, tag(m.policy.state)), h('dt', {}, 'Emergency access excluded'), h('dd', {}, m.safe),
          h('dt', {}, 'Similar policies'), h('dd', {}, m.similar.length ? m.similar.map((s, i) => [i ? ', ' : '', policyLink(s), ` (${s.state.toLowerCase()})`]) : 'None found'))));
    return [h('h1', {}, 'Microsoft-managed policies'),
      h('p', { className: 'lead' }, 'Microsoft adds these in report-only mode and turns them on later if you do nothing. The dates below are estimates: creation date plus 30 days. Message center has the real date.'),
      h('p', {}, guide('https://learn.microsoft.com/entra/identity/conditional-access/managed-policies')),
      h('div', { className: 'stack' }, mine.length ? mine.map(card) : h('p', { className: 'muted' }, 'No policy name starts with "Microsoft-managed:".')),
      templates.length ? [h('h2', {}, 'Made from a template'), h('p', { className: 'muted' }, 'Your team or Baseline security mode may have created these. The "Created by" column in the Entra admin center tells you which.'), h('div', { className: 'stack' }, templates.map(card))] : null];
  }

  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files[0]) open(e.dataTransfer.files[0]); });
  if (DEMO) load(SAMPLE, true); else start();
})();
