export const fmt = (n) => n.toLocaleString('en-US'),
  pad = (n) => String(n).padStart(2, '0'),
  dateText = (d) => +d.slice(0, 2) + ' 月 ' + +d.slice(2, 4) + ' 日';
export const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const amount = (n) =>
  n >= 1e8 ? (n / 1e8).toFixed(2) + ' 亿' : n >= 1e4 ? (n / 1e4).toFixed(1) + ' 万' : fmt(n);
// Fixed per-product identity, shared by the galaxy, legends and tabs.
export const PRODUCTS = {
  Codex: { key: 'codex', kind: 1, color: '#81c6ff' },
  'Claude Code': { key: 'claude', kind: 2, color: '#ff9e74' },
  Cursor: { key: 'cursor', kind: 4, color: '#c3a6ff' },
  'DeepSeek Harness': { key: 'dsh', kind: 5, color: '#75e6bf', shortName: 'DSH' },
};
export const productLabel = (name) => PRODUCTS[name]?.shortName || name;
export const MIXED = { kind: 3, color: '#ffe9a9' };
function tool(name) {
  return {
    name,
    ...PRODUCTS[name],
    only: 0,
    days: new Map(),
    count: 0,
    usage: Array.from({ length: 12 }, () => ({ input: 0, cached: 0, output: 0, messages: new Map() })),
  };
}

export function zoneLabel(offset) {
  const minutes = Math.round(Math.abs(offset) * 60);
  return (
    'UTC' +
    (offset < 0 ? '-' : '+') +
    Math.floor(minutes / 60) +
    (minutes % 60 ? ':' + pad(minutes % 60) : '')
  );
}

export function compute(data, claude, modelUsage, { year, offset }) {
  const models = new Set([
    ...Object.keys(claude?.annual || {}),
    ...Object.values(modelUsage)
      .flat()
      .flatMap((month) => Object.keys(month)),
  ]);
  const dates = new Map(),
    dirs = new Map(),
    hours = Array(24).fill(0),
    months = Array(12).fill(0),
    apps = Object.fromEntries(Object.keys(PRODUCTS).map((name) => [name, tool(name)])),
    cc = apps['Claude Code'];
  let total = 0,
    count = 0;
  for (const [, w, , msgs, days, , , product] of data) {
    const app = apps[product] || apps.Codex;
    app.count += msgs.length;
    if (!dirs.has(w)) dirs.set(w, new Set());
    for (const [d, model] of msgs) {
      if (model) models.add(model);
      const day = d.slice(0, 4);
      dates.set(day, (dates.get(day) || 0) + 1);
      hours[+d.slice(4)]++;
      const month = +d.slice(0, 2) - 1;
      months[month]++;
      app.days.set(day, (app.days.get(day) || 0) + 1);
      const counts = app.usage[month].messages;
      const name = model && model !== '未知' ? model : '未归属';
      counts.set(name, (counts.get(name) || 0) + 1);
      count++;
      dirs.get(w).add(day);
    }
    for (const [date, [i, c, o]] of Object.entries(days)) {
      const row = app.usage[+date.slice(0, 2) - 1];
      row.input += i;
      row.cached += c;
      row.output += o;
      // Claude's annual ledger below already includes all surviving response rows.
      if (app === cc) continue;
      total += i + o;
    }
  }
  if (claude) {
    for (const [raw, read, write, out] of Object.values(claude.annual)) {
      total += raw + read + write + out;
    }
  }
  for (const placeholder of ['未归属', '未知', 'unknown', '<synthetic>']) models.delete(placeholder);
  const tools = Object.values(apps).filter((x) => x.count);
  const productName = tools.map((x) => x.name).join(' × ');
  let overlap = 0;
  // The third field colours a day's star: one product's own hue, or gold when
  // several products shared the day. A single-product report keeps 0.
  const daily = [...dates].sort().map(([day, n]) => {
    const used = tools.filter((t) => t.days.has(day));
    if (used.length > 1) overlap++;
    else used[0].only++;
    return [day, n, tools.length === 1 ? 0 : used.length > 1 ? MIXED.kind : used[0].kind];
  }),
    areas = [...dirs].map(([d, s]) => [d, s.size]).sort((a, b) => b[1] - a[1]);
  const peak = [...daily].sort((a, b) => b[1] - a[1])[0];
  let c = 0,
    streak = 0,
    prev = -1;
  for (let [d] of daily) {
    const day = Date.UTC(year, +d.slice(0, 2) - 1, +d.slice(2)) / 86400000;
    c = prev + 1 === day ? c + 1 : 1;
    prev = day;
    streak = Math.max(c, streak);
  }
  const peakHour = hours.indexOf(Math.max(...hours)),
    peakMonth = months.indexOf(Math.max(...months));
  return {
    year,
    zone: zoneLabel(offset),
    hours,
    months,
    tools,
    productName,
    modelCount: models.size,
    overlap,
    peakHour,
    peakMonth,
    daily,
    areas,
    peak,
    count,
    streak,
    total,
  };
}
