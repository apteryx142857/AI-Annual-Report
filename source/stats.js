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
function tool(name) {
  return {
    name,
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
    ...modelUsage.flatMap((month) => Object.keys(month)),
  ]);
  const dates = new Map(),
    dirs = new Map(),
    hours = Array(24).fill(0),
    months = Array(12).fill(0),
    codex = tool('Codex'),
    cc = tool('Claude Code');
  let total = 0,
    count = 0;
  for (const [, w, , msgs, days, , , product] of data) {
    const app = product === 'Claude Code' ? cc : codex;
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
  const tools = [codex, cc].filter((x) => x.count);
  const productName = tools.map((x) => x.name).join(' × ');
  const overlap = codex.days.size + cc.days.size - dates.size;
  const daily = [...dates]
      .sort()
      .map(([day, n]) => [
        day,
        n,
        tools.length === 1 ? 0 : codex.days.has(day) ? (cc.days.has(day) ? 3 : 1) : 2,
      ]),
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
