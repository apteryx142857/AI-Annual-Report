import { amount, fmt, esc, productLabel } from './stats';

const colors = [
  '#ffc58b',
  '#8acfff',
  '#a8e1cc',
  '#c2afff',
  '#fc9f86',
  '#76a0eb',
  '#fbadc8',
  '#b7d183',
  '#e4ad68',
  '#71c1cc',
  '#aa96cd',
  '#d1d5a0',
  '#9dbcb5',
  '#c79289',
  '#adbeff',
  '#73c797',
  '#8badc0',
  '#d6b6c0',
  '#d79063',
  '#aec2a4',
  '#91a0dc',
];
const rank = (map) => [...map].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);
function combined(months, key) {
  const all = new Map();
  for (const month of months) for (const [name, n] of month[key]) all.set(name, (all.get(name) || 0) + n);
  return all;
}
function pct(n, total) {
  const value = (n / total) * 100;
  return value > 0 && value < 0.01 ? '&lt;0.01%' : value.toFixed(value < 2 ? 2 : 1) + '%';
}
function small(n) {
  if (!n) return '0';
  if (n < 1e6) return '&lt;0.01';
  return (n / 1e8).toFixed(2);
}

// Token amounts follow the calendar day of each usage record. Message counts
// follow the send date and have their own, independent attribution.
function mergeCache(periods) {
  // Accumulate read and input tokens separately. Averaging per-month rates
  // would give a small month the same weight as a large one.
  const result = new Map();
  for (const period of periods)
    for (const [model, [input, read]] of period.cache) {
      const [total, hits] = result.get(model) || [0, 0];
      result.set(model, [total + input, hits + read]);
    }
  return result;
}
const hitRate = (input, read) => (input ? ((100 * read) / input).toFixed(1) + '%' : '—');
function mergePeriods(periods) {
  const total = (key) => periods.reduce((n, m) => n + (m[key] || 0), 0);
  return {
    input: total('input'),
    uncached: total('uncached'),
    cached: total('cached'),
    output: total('output'),
    cache: mergeCache(periods),
    tokens: combined(periods, 'tokens'),
    messages: combined(periods, 'messages'),
  };
}
function byTool(tool, modelUsage, claude, modelCache) {
  const isClaude = tool.name === 'Claude Code';
  // Cursor logs input and output only. Keep its input out of every hit-rate
  // denominator so a missing counter never reads as a 0% cache hit.
  const noCache = tool.name === 'Cursor';
  const months = tool.usage.map((row, i) => {
    const tokens = isClaude
      ? Object.entries(claude.months[i]).map(([name, [base, read, write]]) => [name, base + read + write])
      : Object.entries(modelUsage[tool.key]?.[i] || {});
    const cache = new Map(Object.entries(modelCache[tool.key]?.[i] || {}));
    return { ...row, uncached: noCache ? row.input : 0, tokens: new Map(tokens), cache };
  });
  const annual = mergePeriods(months);
  if (isClaude) {
    // The daily cache rows combine model input and output. The annual rollup
    // has four counters. Never infer historical cache reads from token ratios.
    annual.cache.clear();
    annual.input = annual.cached = annual.output = 0;
    for (const [name, [raw, read, write, out]] of Object.entries(claude.annual)) {
      annual.cache.set(name, [raw + read + write, read]);
      annual.input += raw + read + write;
      annual.cached += read;
      annual.output += out;
      annual.tokens.set(name, raw + read + write + out);
    }
  }
  return { name: tool.name, color: tool.color, annual, months, dates: [...tool.days.keys()].sort() };
}
export function spectrum(tools, modelUsage, claude, modelCache) {
  const apps = tools.map((tool) => byTool(tool, modelUsage, claude, modelCache));
  const all = {
    name: '合计',
    dates: apps.flatMap((app) => app.dates).sort(),
    annual: mergePeriods(apps.map((app) => app.annual)),
    months: apps[0].months.map((_, i) => mergePeriods(apps.map((app) => app.months[i]))),
  };
  const views = apps.length > 1 ? [all, ...apps] : apps;
  const { annual } = all;
  const compactDate = (d) => esc(d.slice(0, 2) + '.' + d.slice(2, 4));
  const names = new Set([...rank(annual.tokens), ...rank(annual.messages)].map(([name]) => name));
  names.delete('未归属');
  const color = new Map([...names].map((n, i) => [n, colors[i % colors.length]]));
  color.set('未归属', '#a5b2c7');
  const baseFields = [
    ['输入（含缓存）', 'input'],
    ['缓存读取', 'cached'],
    ['输出', 'output'],
  ];
  usage.hasTokens = (source) => sum(views[source]?.annual.tokens || new Map()) > 0;
  return usage;
  function usage(selected, byMessages, source = 0, showCache = false) {
    const view = views[source];
    const { months, annual, dates } = view;
    const recorded = dates.filter((d) => selected < 0 || +d.slice(0, 2) === selected + 1);
    const active = new Set(recorded).size;
    const range =
      active > 1
        ? compactDate(recorded[0]) + ' – ' + compactDate(recorded.at(-1))
        : active
          ? compactDate(recorded[0])
          : '暂无消息';
    const missing = sum(annual.tokens) - months.reduce((s, m) => s + sum(m.tokens), 0);
    const claudeOnly = view.name === 'Claude Code';
    const combinedView = view === all;
    const through =
      claudeOnly || combinedView ? Number(claude?.through?.slice(5, 7) || 0) : 0;
    const partial = selected >= 0 && selected < through;
    const peakTokens = Math.max(...months.map((m) => sum(m.tokens)));
    const unitSize = peakTokens < 1e4 ? 1 : peakTokens < 1e8 ? 1e4 : 1e8;
    const fields = partial
      ? combinedView
        ? apps.map((app) => [productLabel(app.name), app.name])
        : [
            ['普通输入和输出', 'base'],
            ['可查缓存读写', 'known'],
          ]
      : claudeOnly && selected < 0
        ? [...baseFields.slice(0, 2), ['缓存写入', 'created'], baseFields[2]]
        : baseFields;
    const productTabs =
      views.length > 1
        ? `<div class="tool-tabs${views.length > 4 ? ' dense' : ''}" role="group" aria-label="用量来源">${views
            .map((v, i) => {
              const n = sum((v.months[selected] ?? v.annual).tokens);
              const dot = v.color ? ` style="--tool:${v.color}"` : '';
              return `<button data-fn="product" data-n="${i}" aria-label="${esc(v.name)}" aria-pressed="${source === i}"${dot}><span class="tab-name">${esc(productLabel(v.name))}</span><small>${amount(n)}</small></button>`;
            })
            .join('')}</div>`
        : '';
    const foot =
      !byMessages && view.name === 'Cursor' && !sum(annual.tokens)
        ? '<div class="meter-note">较新版本的 Cursor 不在本地保存 Token 用量，可切换到「消息数」查看模型分布</div>'
        : byMessages && view.name !== 'Codex'
        ? '<div class="meter-note">缺少回复模型标记的消息计入「未归属」</div>'
        : missing
          ? `<div class="meter-note" data-exact="Claude Code 有 ${fmt(missing)} 个缓存读写 Token 仅计入全年。每月用量只统计有日期的部分。">${combinedView ? '月图含全部工具。' : ''}Claude Code 有 ${amount(missing)} 缓存 Token 仅计全年</div>`
          : '';

    const metric = byMessages ? 'messages' : 'tokens';
    const period = selected < 0 ? '全年' : selected + 1 + ' 月';
    const current = months[selected] ?? annual;
    const tokens = sum(current.tokens);
    const values = { ...current };
    if (claudeOnly && selected < 0)
      values.created = Object.values(claude.annual).reduce((total, v) => total + v[2], 0);
    if (partial) {
      if (combinedView) for (const app of apps) values[app.name] = sum(app.months[selected].tokens);
      else {
        values.base = Object.values(claude.months[selected]).reduce((s, [n]) => s + n, 0);
        values.known = tokens - values.base;
      }
    }
    const totals = months.map((row) => sum(row[metric]));
    const peak = Math.max(1, ...totals);
    const unit = byMessages ? '条消息' : 'Token';
    const order = rank(annual[metric]);
    const entries = rank(current[metric]);
    const count = sum(current[metric]);
    const annualCount = sum(annual[metric]);
    const context =
      selected >= 0 && annualCount
        ? `<div class="share-context"><span>${partial && !byMessages ? '至少占全年' : '占全年'}${byMessages ? '消息数' : '用量'} <strong>${pct(count, annualCount)}</strong></span><span>全年共 ${byMessages ? fmt(annualCount) + ' 条' : amount(annualCount) + ' Token'}</span></div>`
        : '';
    const daily =
      !partial && !byMessages
        ? amount(Math.round(tokens / (active || 1))) + ' Token'
        : fmt(Math.round(sum(current.messages) / (active || 1))) + ' 条消息';
    const coverage = active ? [range, fmt(active) + ' 个活跃日', '活跃日均 ' + daily] : [range];
    const rate = partial ? '—' : hitRate(current.input - current.uncached, current.cached);
    const rateDetail =
      rate === '—'
        ? '缺少完整的缓存读取或输入记录'
        : '缓存读取 ' + fmt(current.cached) + ' ÷ 总输入 ' + fmt(current.input - current.uncached) + ' = ' + rate +
          (current.uncached ? '（Cursor 未记录缓存，不计入分母）' : '');
    const modelId = (name) => order.findIndex(([id]) => id === name);
    const split = (name, width) =>
      `<i data-model="${modelId(name)}" style="--tint:${color.get(name)};--size:${width}%" aria-hidden="true"></i>`;
    function bar(row, m) {
      const value = totals[m];
      const note = `${m + 1} 月 · ${!byMessages && m < through ? '已记录 ' : ''}${fmt(value)} ${unit}`;
      const slices = order
        .map(([name]) => {
          const v = row[metric].get(name);
          return v ? split(name, (100 * v) / value) : '';
        })
        .join('');
      return `<button class="month-column${value ? ' has-value' : ''}" data-n="${m}" data-fn="usageMonth" aria-pressed="${m === selected}"
        aria-label="${note}" data-exact="${note}" style="--height-n:${value / peak};--delay:${m * 68}ms">
        <span class="column-wrap"><span class="bar-value">${byMessages || unitSize === 1 ? value : unitSize === 1e4 ? (value > 0 && value < 1e4 ? '&lt;1' : Math.round(value / 1e4)) : small(value)}</span>
        <span class="bar-slices">${slices}</span></span><span class="axis-month">${m + 1}</span></button>`;
    }
    const modelRows = entries
      .map(([name, value]) => {
        const label = esc(name);
        const compact = name.replace(/^(gemini-[\d.]+-(?:pro|flash))-preview$/, '$1');
        const shortLabel = esc((names.has(compact) ? name : compact).replace(/^claude-/, '').replace(/-20[0-9]{6}$/, ''));
        const note = name === '未归属' ? ' · 缺少明确的模型记录' : '';
        const [input, read] = current.cache.get(name) || [];
        const hit = hitRate(input, read);
        // Annual cache counters may have no dates. Keep the unallocated part
        // explicit instead of spreading it over months by token share.
        const dated =
          !byMessages && selected < 0 && missing
            ? months.reduce((n, m) => n + (m.tokens.get(name) || 0), 0)
            : value;
        const breakdown =
          value > dated
            ? ' · 月图合计 ' + fmt(dated) + '，另有 ' + fmt(value - dated) + ' 个缓存读写 Token 仅计入全年'
            : '';
        const detail = input
          ? '缓存命中率 ' + hit + '（' + fmt(read) + ' / ' + fmt(input) + '）'
          : '无完整缓存记录';
        return `<li data-model="${modelId(name)}" style="--tint:${color.get(name)};--share:${count ? value / count : 0}" data-exact="${label} · ${fmt(value)} ${unit}${note} · ${detail}${breakdown}">
        <span class="model-name${name.length > 15 ? ' long' : ''}"><span class="full-model">${label}</span><span class="short-model" aria-hidden="true">${shortLabel}</span></span>
        <span class="model-amount">${byMessages ? fmt(value) : amount(value)}</span>
        <span class="model-ratio">${pct(value, count)}</span><span class="model-hit">${hit}</span></li>`;
      })
      .join('');
    return `<section class="volume${productTabs ? ' dual' : ''}">
      ${productTabs}
      <div class="kicker"><span class="spark">✦</span> 光谱 · ${period}${partial ? '已记录' : ''}用量 <span class="coverage">${coverage.map((v) => `<span>${v}</span>`).join('')}</span></div>
      <h2 class="usage-total" data-tokens="${tokens}" data-exact="${fmt(tokens)} Token">${amount(tokens)} <small>Token</small></h2>
      <dl class="volume-parts${fields.length > 3 ? ' with-writes' : ''}">${fields
        .map(
          ([label, key]) =>
            `<div data-exact="${label} · ${fmt(values[key])} Token"><dt>${label}</dt><dd>${amount(values[key])}</dd></div>`,
        )
        .join('')}
        <div><dt>用户消息</dt><dd>${fmt(sum(current.messages))} 条</dd></div>
      </dl>
      <div class="usage-heading"><h3>${byMessages ? '每月消息' : '每月用量'} <small>· ${byMessages ? '条' : unitSize === 1 ? 'Token' : unitSize === 1e4 ? '万 Token' : '亿 Token'}</small></h3>
       <button class="annual" data-fn="usageMonth" data-n="-1" aria-pressed="${selected === -1}">全年</button></div>
      <div role="group" aria-label="按月查看用量和模型，重复点选回到全年" class="month-chart${selected >= 0 ? ' filtered' : ''}">${months.map(bar).join('')}</div>${foot}
    </section>
    <section class="distribution${showCache ? ' show-cache' : ''}${entries.length > 16 ? ' crowded' : ''}">
      <div class="usage-heading"><h3>模型占比 <small>· ${period}</small></h3>
        <div class="usage-switch" role="group" aria-label="模型占比统计口径">
          <button data-fn="usageMode" data-n="0" aria-pressed="${!byMessages}">Token</button>
          <button data-fn="usageMode" data-n="1" aria-pressed="${byMessages}">消息数</button>
        </div>
      </div>
      <div class="share-strip">${entries.map(([name, v]) => split(name, (100 * v) / count)).join('')}</div>
      <div class="cache-line${entries.length <= 7 ? ' few' : ''}">
              <span data-exact="${rateDetail}">缓存命中率 <strong class="cache-rate">${rate}</strong></span>
              ${
                entries.length
                  ? `<span class="cache-columns"><span>占比</span><span>缓存命中率</span></span>
              <button type="button" data-fn="cacheToggle" aria-pressed="${showCache}">${showCache ? '查看占比' : '查看缓存命中率'}</button>`
                  : ''
              }
      </div>
      ${
        entries.length
          ? `<ul class="model-list${entries.length <= 7 ? ' short-list' : ''}" style="--half:${Math.ceil(entries.length / 2)};--entries:${entries.length}">${modelRows}</ul>`
          : `<div class="usage-empty">${period}没有${byMessages ? '消息' : 'Token 用量'}记录</div>`
      }
    ${context}
    <div class="cache-foot" data-exact="按 Token 数计算。缓存读取量除以总输入量，分母已含缓存读取和写入，不含输出。缺少完整输入明细时显示「—」。">
      缓存命中率 = 缓存读取 Token ÷ 总输入 Token（含缓存读写）
    </div></section>`;
  }
}

// Animate the full sweep on arrival, keeping filters fast and readable.
export function animateUsage(root, start, entering) {
  const chart = root.querySelector('.month-chart');
  chart.style.setProperty('--start', start + 'ms');
  chart.classList.add(entering ? 'entering' : 'updating');
  if (!entering) return;
  const strip = root.querySelector('.share-strip');
  strip.style.animationDelay = start + 'ms';
  strip.classList.add('entering');
  const value = root.querySelector('.usage-total');
  const total = Number(value.dataset.tokens);
  const begin = performance.now() + start;
  function tick(now) {
    if (!value.isConnected) return;
    const t = Math.min(1, Math.max(0, (now - begin) / 1420));
    value.firstChild.nodeValue = amount(Math.round(total * (1 - (1 - t) ** 3))) + ' ';
    if (t < 1) requestAnimationFrame(tick);
  }
  tick(begin);
}

// Surface precise unrounded amounts without moving the chart or opening a dialog.
// The same model identifier links the list, the proportion strip and every month.
export function bindUsage(root) {
  let active;
  const tip = document.createElement('div');
  tip.className = 'usage-tip';
  tip.hidden = true;
  root.after(tip);
  function clear() {
    if (!active) return;
    active = null;
    tip.hidden = true;
    root.querySelectorAll('.model-muted').forEach((el) => el.classList.remove('model-muted'));
  }
  function show(el) {
    if (el === active) return;
    clear();
    if (!el) return;
    active = el;
    const model = el.dataset.model;
    if (model !== undefined)
      root
        .querySelectorAll('i[data-model]')
        .forEach((x) => x.classList.toggle('model-muted', x.dataset.model !== model));
    tip.textContent = el.dataset.exact;
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    const x = Math.max(
      8,
      Math.min(innerWidth - 8 - tip.offsetWidth, box.x + (box.width - tip.offsetWidth) / 2),
    );
    const y = box.top - tip.offsetHeight - (el.classList.contains('month-column') ? 26 : 7);
    tip.style.transform =
      'translate(' + Math.round(x) + 'px,' + Math.round(y < 48 ? box.bottom + 5 : y) + 'px)';
  }
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse') show(e.target.closest('[data-exact]'));
  });
  root.addEventListener('pointerout', (e) => {
    if (e.pointerType === 'mouse' && active && !active.contains(e.relatedTarget)) clear();
  });
  root.addEventListener('focusin', (e) => {
    if (e.target.matches('[data-exact]:focus-visible')) show(e.target);
  });
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('#page [data-exact]');
    if (e.pointerType !== 'mouse' && el && !el.matches('button')) show(el === active ? null : el);
    else clear();
  });
  root.addEventListener('focusout', clear);
  window.addEventListener('blur', clear);
  window.addEventListener('resize', clear);
  window.addEventListener('keydown', clear);
  new MutationObserver(clear).observe(root, { childList: true });
}
