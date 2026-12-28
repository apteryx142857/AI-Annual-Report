import { fmt, pad, esc, dateText as date, amount as compact, PRODUCTS } from './source/stats';
import { overviewGrid, palette, calendarColumns } from './source/calendar.js';
// The explorer deliberately receives aggregate records only. It never fetches data.
const css = `
#explorer {
  --ink:#0d1b2a; --paper:#faf3e4; --muted:#a8bcc8; --dim:#839eaf;
  --gold:#ffb579; --aqua:#7dc8c7; --hair:rgba(161,200,213,.18);
  --serif:Georgia,"Songti SC","Noto Serif CJK SC",SimSun,serif;
  --pad:clamp(22px,4.6vw,66px);
  position:fixed; inset:0; width:min(92vw,1200px); height:92vh; height:92dvh;
  max-width:none; max-height:none; padding:0; margin:auto; overflow:hidden;
  color:var(--paper); background:#0d1b2a; color-scheme:dark;
  border:1px solid rgba(183,205,216,.23); border-radius:20px;
  box-shadow:0 20px 140px #02091291; text-align:left; letter-spacing:0;
  font:14px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;
  font-variant-numeric:tabular-nums; touch-action:auto; user-select:text; text-shadow:none;
}
#explorer[open]{display:flex; flex-direction:column}
#explorer::backdrop{background:#06102099; backdrop-filter:blur(8px)}
#explorer, #explorer *{box-sizing:border-box}
#explorer *{scrollbar-color:#3d596c transparent;scrollbar-width:thin}
#explorer :is(p,h2,h3,h4){margin:0; padding:0; letter-spacing:normal}
#explorer :is(button,select,input){width:auto; min-width:0; margin:0; font:inherit; color:inherit; letter-spacing:0; border:1px solid var(--hair); border-radius:8px; background:#132638; height:36px; padding:0 11px; cursor:pointer; box-shadow:none; text-transform:none; white-space:nowrap}
#explorer :is(button,select):hover{color:var(--gold); border-color:#ffb57980}
#explorer :focus-visible{outline:2px solid var(--gold); outline-offset:2px}
#explorer input{cursor:text; width:205px}
#explorer input::placeholder{color:var(--muted)}
#explorer button:disabled{opacity:.38; cursor:default}
#explorer .ex-head{display:flex; align-items:center; padding:19px var(--pad); gap:20px; z-index:1; border-bottom:1px solid var(--hair)}
#explorer h2{font:600 26px/1.2 var(--serif); letter-spacing:.04em}
#explorer .ex-head span{font:italic 22px Georgia; color:var(--gold)}
#explorer .ex-nav{margin-left:auto;display:flex; gap:9px}
#explorer .ex-nav button{background:transparent; border:0; color:var(--muted); padding:0 8px}
#explorer .ex-nav button:hover{color:var(--gold)}
#explorer .ex-close{background:transparent; width:36px; padding:0; border-radius:50%; display:grid; place-items:center}
#explorer .ex-scroll{overflow:auto; overscroll-behavior:contain; padding:0 var(--pad) 48px; background:radial-gradient(100% 490px at 90% -120px,#294b5b80,transparent)}
#explorer .ex-group{padding:28px 0 32px; border-bottom:1px solid var(--hair)}
#explorer .ex-group:last-child{border:0}
#explorer .ex-flex{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#explorer .ex-between{justify-content:space-between}
#explorer .ex-note{font-size:13px; color:var(--muted)}
#explorer .ex-meta{font-size:12px; color:var(--muted); font-family:ui-monospace,monospace; letter-spacing:.06em}
#explorer .ex-controls{font-size:13px;gap:8px}
#explorer .ex-controls select{max-width:190px}
#explorer .ex-reset{background:transparent;color:var(--muted)}
#explorer .ex-usage:not(:empty){margin-top:15px;overflow-wrap:anywhere}
#explorer .ex-stat{display:grid; grid-template-columns:1fr 1fr 1fr 1fr 1.15fr; margin-top:21px; gap:12px}
#explorer .ex-stat>div+div{border-left:1px solid var(--hair); padding-left:clamp(8px,2.5vw,34px)}
#explorer .ex-stat strong{display:block; font:400 clamp(26px,3.6vw,48px)/1.2 Georgia,var(--serif); letter-spacing:-.04em; margin-bottom:6px}
#explorer .ex-stat>div:first-child strong{color:var(--gold)}
#explorer h3{display:flex; align-items:center; gap:10px; font:600 23px/1.5 var(--serif)}
#explorer h3 i{font:italic 19px Georgia; color:var(--gold); border-right:1px solid var(--hair); padding-right:12px}
#explorer h4{font-weight:500; font-size:15px}
#explorer .ex-hint{color:var(--gold); min-height:21px; font-size:13px}
#explorer .ex-grid{display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:26px 6%}
#explorer .ex-grid>div{min-width:0}
#explorer .ex-gap{margin-top:25px}
#explorer .ex-heat{display:grid; grid-template-columns:repeat(var(--weeks),minmax(0,1fr)); grid-template-rows:20px repeat(7,1fr); gap:clamp(2px,.28vw,5px); margin:18px 0 12px}
#explorer .ex-heat span{font:11px/16px ui-monospace,monospace;color:var(--muted)}
#explorer .ex-heat i{display:block; border-radius:3px; aspect-ratio:1.12; cursor:crosshair}
#explorer .ex-heat i:hover{outline:1px solid white; outline-offset:1px}
#explorer .ex-key{display:flex; align-items:center; gap:5px; font-size:12px; color:var(--muted)}
#explorer .ex-key i{width:11px; height:11px; border-radius:2px}
#explorer .ex-hist{display:flex; align-items:stretch; gap:2px; height:126px; margin:12px 0 28px; border-bottom:1px solid var(--hair);
background:repeating-linear-gradient(0deg,transparent 0 30px,rgba(180,209,225,.08) 30px 31px)}
#explorer .ex-hist>*{display:flex; align-items:end; position:relative; flex:1; height:100%; padding:0 1.5%; background:none; border:0; border-radius:0; width:auto; margin:0}
#explorer .ex-hour>*{padding:0 .5%}
#explorer .ex-hist button:hover{background:#ffb5791a}
#explorer .ex-hist b{background:linear-gradient(var(--aqua),#387285); border-radius:3px 3px 0 0; display:block; width:100%}
#explorer .ex-hist .ex-best b, #explorer .ex-hist button:hover b{background:linear-gradient(#ffd8a9,#ed9155)}
#explorer .ex-hist span{position:absolute; top:calc(100% + 5px); left:50%; transform:translateX(-50%); color:var(--muted); font:11px/16px ui-monospace,monospace}
#explorer .ex-hist .ex-best span{color:var(--gold)}
#explorer .ex-rank{display:grid; gap:12px; margin:15px 0}
#explorer .ex-line{position:relative; display:flex; gap:12px; align-items:center; justify-content:space-between; padding:0 0 7px; line-height:1.35; white-space:nowrap; background:none; font-size:14px; width:100%; height:auto; border:0; border-radius:0; border-bottom:2px solid #1b3143}
#explorer .ex-line::after{content:''; position:absolute; left:0; bottom:-2px; width:var(--length); height:2px; background:var(--aqua)}
#explorer .ex-line:first-child::after{background:var(--gold)}
#explorer .ex-line span{overflow:hidden; text-overflow:ellipsis}
#explorer .ex-line b{font:400 16px Georgia}
#explorer .ex-rail{display:flex; width:100%; height:6px; border-radius:3px; overflow:hidden; gap:2px; margin:10px 0}
#explorer .ex-source{display:flex; gap:9px 20px; flex-wrap:wrap; align-items:center}
#explorer .ex-source span{display:inline-flex; gap:8px; align-items:center; color:var(--muted); font-size:13px}
#explorer .ex-source b{font:18px Georgia;color:var(--paper)}
#explorer .ex-source i{width:8px; height:8px; border-radius:50%}
#explorer .ex-table{overflow:auto; max-height:62vh; margin:12px 0; overscroll-behavior-x:contain}
#explorer #ex-total{margin-top:8px}
#explorer table{border-collapse:separate; border-spacing:0; font-size:13px; width:100%; text-align:right; white-space:nowrap}
#explorer td,#explorer th{padding:13px 8px; border-bottom:1px solid var(--hair); font-weight:400; text-align:right}
#explorer tbody tr:hover{background:#20394966}
#explorer th{position:sticky; top:0; z-index:1; background:var(--ink); font-size:12px; color:var(--muted)}
#explorer td:first-child,#explorer th:first-child{text-align:left; padding-left:0; min-width:155px; max-width:240px; white-space:normal; overflow-wrap:anywhere}
#explorer td small{font-size:11px; color:var(--muted); display:block}
#explorer .ex-product-label{color:var(--aqua);white-space:nowrap;margin-right:6px}
#explorer .ex-product-label.ex-claude{color:var(--gold)}
#explorer .ex-product-label.ex-cursor{color:#c3a6ff}
#explorer .ex-product-label.ex-dsh{color:${PRODUCTS['DeepSeek Harness'].color}}
#explorer .ex-highlight{color:var(--gold)}
#explorer details{font-size:13px; color:var(--muted); margin-top:22px; max-width:78ch}
#explorer summary{cursor:pointer; color:var(--paper); font-size:15px}
#explorer details p{margin-top:12px}
#explorer .ex-empty{padding:28px 0; color:var(--muted)}
@media(max-width:860px){
 #explorer{width:96vw; height:96dvh; --pad:24px}
 #explorer .ex-head{gap:12px}
 #explorer .ex-nav{gap:1px}
 #explorer .ex-nav button{font-size:13px}
 #explorer .ex-hist{height:105px}
 #explorer #ex-total::after{content:" · 左右滑动查看更多"}
 #explorer td:first-child,#explorer th:first-child{position:sticky;left:0;background:var(--ink);box-shadow:6px 0 8px -5px #0005;max-width:153px;min-width:128px}
 #explorer th:first-child{z-index:2}
 #explorer .ex-stat strong{font-size:clamp(24px,4vw,36px)}
 #explorer .ex-heat i{border-radius:2px; aspect-ratio:.85}
}
@media(max-width:680px){
 #explorer{width:100vw;height:100dvh;--pad:20px;border:0;border-radius:0}
 #explorer .ex-head{padding-block:calc(12px + env(safe-area-inset-top)) 12px}
 #explorer .ex-head span{display:none}
 #explorer .ex-nav button{padding:0 5px;font-size:12px}
 #explorer .ex-nav button:first-child{display:none}
 #explorer h2{font-size:21px}
 #explorer h3{font-size:21px}
 #explorer .ex-grid{grid-template-columns:minmax(0,1fr)}
 #explorer .ex-stat{grid-template-columns:repeat(3,1fr);gap:15px 8px}
 #explorer .ex-stat>div+div{border:0;padding-left:0}
 #explorer .ex-stat>div:last-child{grid-column:span 2}
 #explorer .ex-stat strong{font-size:28px;margin-bottom:1px}
 #explorer .ex-heat{gap:2px 1px}
 #explorer .ex-heat i{aspect-ratio:.56;border-radius:1px}
 #explorer .ex-controls select{max-width:146px;flex:1}
 #explorer .ex-controls{width:100%}
 #explorer .ex-products{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
 #explorer .ex-controls.ex-products select{width:100%;max-width:none}
 #explorer .ex-controls input{width:55%}
 #explorer .ex-group{padding:21px 0}
 #explorer .ex-scroll{padding-bottom:calc(32px + env(safe-area-inset-bottom))}
 #explorer .ex-meta{font-size:11px}
 #explorer .ex-head{gap:8px}
 #explorer .ex-note{font-size:12px}
}
@media(max-width:370px){
 #explorer{--pad:14px}
 #explorer .ex-nav button:nth-child(2){display:none}
 #explorer .ex-controls{gap:5px}
 #explorer .ex-controls select{max-width:110px}
 #explorer #ex-product{padding-inline:5px;font-size:12px}
}
`;

export function openExplorer(data, opts = {}) {
  const existing = document.querySelector('dialog#explorer');
  if (existing) {
    existing.close();
    existing.remove();
  }

  const pct = (n, t) => (t ? ((n / t) * 100).toFixed(1) + '%' : '—');
  const sum = (rows, key) => rows.reduce((v, r) => v + r[key], 0);
  const freq = (keys) => {
    const counts = new Map();
    keys.forEach((k) => counts.set(k, (counts.get(k) || 0) + 1));
    return Array.from(counts).sort((a, b) => b[1] - a[1]);
  };
  const options = (list) => list.map(([v, k]) => `<option value="${esc(v)}">${esc(k)}</option>`).join('');
  const { claude, year, zone } = opts;
  const productOf = (r) => r[7] || 'Codex';
  const products = Object.keys(PRODUCTS).filter((p) => data.some((r) => productOf(r) === p));
  const hasClaude = products.includes('Claude Code');
  const hasCodex = products.includes('Codex');
  const hasCursor = products.includes('Cursor');
  const hasDsh = products.includes('DeepSeek Harness');
  const paired = products.length > 1;
  const history = hasClaude && !!claude?.through;
  const monthlyNote = 'Claude Code 早期只有年度缓存总量，月度用量只含能定位到月份的部分。';
  const sessionNote = '仅统计能归到具体对话的用量。Claude Code 的早期汇总无法分配给对话或工作区。';
  const months = Array.from({ length: 12 }, (_, i) => [pad(i + 1), i + 1 + ' 月']);
  const metrics = [
    ['t', '总 Token'],
    ['u', 'Token（不含缓存读取）'],
    ['o', '输出 Token'],
    ['n', '消息数'],
    ['a', '活跃天数'],
  ];
  const dialog = document.createElement('dialog');
  dialog.id = 'explorer';
  dialog.setAttribute('aria-labelledby', 'ex-title');
  dialog.innerHTML = `
    <style>${css}</style>
    <div class="ex-head">
      <h2 id="ex-title">${opts.demo ? '模拟数据' : '数据总览'}</h2><span>${esc(year)}</span>
      <div class="ex-nav">
        <button data-go="home">概况</button><button data-go="rhythm">节奏</button>
        <button data-go="projects">工作区</button><button data-go="table">对话榜</button>
      </div>
      <button type="button" class="ex-close" aria-label="关闭数据总览" autofocus>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="M2 2l12 12M14 2L2 14"/>
        </svg>
      </button>
    </div>
    <div class="ex-scroll" tabindex="-1">
      <div class="ex-group" id="ex-home">
        <div class="ex-flex ex-between">
          <div class="ex-meta" id="ex-scope"></div>
          <div class="ex-controls ex-flex ${paired ? 'ex-products' : ''}">
            <select id="ex-product" aria-label="产品" ${paired ? '' : 'hidden'}><option value="">全部产品</option>${products.map((p) => `<option>${p}</option>`).join('')}</select>
            <select id="ex-space" aria-label="工作区"></select>
            <select id="ex-month" aria-label="月份"><option value="">全年</option>${options(months)}</select>
            <button id="ex-reset" class="ex-reset">重置</button>
          </div>
        </div>
        <div class="ex-stat" id="ex-stats" aria-live="polite"></div>
        <p class="ex-usage ex-note" id="ex-usage-note"></p>
      </div>
      <div class="ex-group" id="ex-rhythm"></div>
      <div class="ex-group" id="ex-projects">
        <div class="ex-flex ex-between">
          <h3><i>02</i>工作区与来源</h3>
          <select aria-label="工作区排序" id="ex-metric">${options([
            ['n', '消息数'],
            ['t', '总 Token'],
            ['a', '活跃天数'],
            ['c', '对话数'],
          ])}</select>
        </div>
        <div class="ex-grid ex-gap">
          <div><div id="ex-work"></div><p class="ex-note" id="ex-topn"></p></div>
          <div id="ex-devices"></div>
        </div>
      </div>
      <div class="ex-group" id="ex-topics"></div>
      <div class="ex-group" id="ex-table">
        <div class="ex-flex ex-between">
          <h3><i>04</i>对话榜</h3>
          <div class="ex-controls ex-flex">
            <input id="ex-search" type="search" aria-label="搜索对话" placeholder="工作区、标题、短 ID">
            <select id="ex-sort" aria-label="对话排序">${options(metrics)}</select>
          </div>
        </div>
        <p class="ex-note" id="ex-total"></p>
        <div id="ex-rows"></div>
        <div class="ex-flex ex-between">
          <span class="ex-meta" aria-live="polite" id="ex-pages"></span>
          <div class="ex-flex"><button id="ex-first">首页</button><button id="ex-back">上一页</button><button id="ex-next">下一页</button></div>
        </div>
        <details>
          <summary>这些数字是怎么算的？</summary>
          ${opts.demo ? `
          <p>这份演示使用真实模型名称。设备、工作区、对话和来信均为虚构，用量与占比均为模拟值。演示不读取你的本机记录。</p>
          <p>模拟器按固定随机种子生成一年的消息和用量。同一天在多台设备上发消息只算一个活跃日。总 Token 包含输入和输出，缓存读写已计入输入。Cursor 没有缓存记录，不参与缓存命中率计算。</p>` : `
          <p>统计 ${esc(year)} 年 ${esc(zone)} 的本地记录。有用户消息的日期称为活跃日。空白处也可能是缺少日志。对话榜搜索会同步筛选总览。</p>
          ${hasCodex ? '<p>Codex 日志包含压缩文件和归档。子代理、exec 和从分支继承的旧回合不计。模型取发送时关联的上下文。用量优先使用逐响应记录，旧日志在累计量变化时按最后一笔用量估算。</p>' : ''}
          ${hasDsh ? '<p>DeepSeek Harness（DSH）按会话事件统计。输入包含普通输入、缓存读取和缓存写入。推理 Token 已计入输出，不重复相加。</p>' : ''}
          <p>对话数、模型和工作区数按所选期间有消息的对话统计。未选择显示会话标题时，使用对话代号。</p>
          <p>总 Token 为输入与输出之和，含缓存。缓存命中率为缓存读取量占有缓存记录的工具输入总量的比例。用量随记录时间归入各月，跨月时可能出现仅有用量的行。横线代表缺少记录，Token 数不等于账单。</p>
          ${hasCursor ? '<p>Cursor 消息取自本机 globalStorage/state.vscdb 中的对话气泡，只读取类型、时间、模型和用量字段。子代理、并行多模型的副本和模拟消息不计。Cursor 只记录输入与输出 Token，不含缓存读写，因此不参与缓存命中率。较新版本的 Cursor 不再在本地保存用量，此时只统计消息。</p>' : ''}
          ${hasClaude ? '<p>Claude Code 消息取自输入历史，由项目日志补充。只有能匹配到唯一回复模型的消息才归到该模型，其余列为“未归属”。</p>' : ''}
          ${
            history
              ? `
          <p>Claude Code 全年用量合并早期汇总${claude?.through ? `（截至 ${esc(claude.through)}）` : ''}和后续项目日志，去掉了重叠部分。输入包含普通输入、缓存读取与缓存写入。扣除缓存读取后仍含缓存写入和输出。${monthlyNote}月度汇总无法分开普通输入与输出，因此不计算该汇总的缓存读取率。</p>
          <p>按工作区或关键词筛选时，总览和对话榜都${sessionNote}即使没有筛选，工作区和对话榜也只列出能归属的用量，加总可能小于全年用量。</p>`
              : ''
          }`}
        </details>
      </div>
    </div>`;
  const get = (name) => dialog.querySelector('#ex-' + name);
  const area = dialog.querySelector('.ex-scroll');
  const goto = (name) =>
    (area.scrollTop += get(name).getBoundingClientRect().top - area.getBoundingClientRect().top);
  let rows = [],
    projects = [],
    page = 0;
  const productFilter = get('product');
  const selectedProduct = (r) => !productFilter.value || productOf(r) === productFilter.value;
  const includesClaude = () => hasClaude && ['', 'Claude Code'].includes(productFilter.value);
  function setWorkspaces(selected) {
    const counts = freq(data.filter(selectedProduct).flatMap((r) => r[3].map(() => r[1])));
    const spaces = counts.map(([w]) => [w, w]);
    get('space').innerHTML = '<option value="">全部工作区</option>' + options(spaces);
    if (spaces.some(([name]) => name === selected)) get('space').value = selected;
  }
  function bars(values, byMonth) {
    const max = Math.max(...values);
    const mark = values.findIndex((v) => v === max);
    const el = byMonth ? 'button' : 'div';
    const key = byMonth ? 'monthly' : 'hourly';
    const hist = values
      .map((value, i) => {
        const name = byMonth ? `${i + 1} 月` : `${pad(i)}:00 – ${pad(i)}:59`;
        const note = `${name} · ${fmt(value)} 条`;
        const attr = byMonth ? `data-month="${pad(i + 1)}" aria-label="筛选 ${note}"` : '';
        const label = byMonth ? i + 1 : i % 3 === 0 ? pad(i) : '';
        return `<${el} ${attr} data-note="${note}" data-readout="${key}" class="${max && i === mark ? 'ex-best' : ''}">
        <b style="height:${value ? Math.max((value / max) * 100, 2) : 0}%"></b><span>${label}</span>
      </${el}>`;
      })
      .join('');
    const peak = max ? `${byMonth ? mark + 1 + ' 月' : pad(mark) + ' 时'}最多 · ${fmt(max)} 条` : '暂无消息';
    return `<div>
      <div class="ex-flex ex-between">
        <h4>${byMonth ? '每月消息' : '发送时刻'}</h4>
        <span class="ex-hint" id="ex-${key}">${peak}</span>
      </div>
      <div class="ex-hist ${byMonth ? '' : 'ex-hour'}">${hist}</div>
    </div>`;
  }

  function calendar(messages, annual, month) {
    const byDate = freq(messages.map((m) => m[0].slice(0, 4)));
    const peak = byDate.length ? `${date(byDate[0][0])} 最多 · ${fmt(byDate[0][1])} 条` : '当期没有消息记录';
    const { cells, streak } = overviewGrid(byDate, month, year);
    const years = new Map(freq(annual.map((m) => +m[0].slice(0, 2))));
    const hours = new Map(freq(messages.map((m) => +m[0].slice(-2))));
    get('rhythm').innerHTML = `
      <div class="ex-flex ex-between">
        <h3><i>01</i>工作节奏</h3><span id="ex-day" class="ex-hint">${peak}</span>
      </div>
      <div class="ex-heat" style="--weeks:${calendarColumns(year)}" role="img" aria-label="全年消息热力图，最长连续 ${streak} 天">${cells}</div>
      <div class="ex-flex ex-between">
        <span class="ex-note">每列从周一到周日，最长连续 ${streak} 天</span>
        <div class="ex-key">少 ${palette.map((color) => `<i style="background:${color}"></i>`).join('')} 多</div>
      </div>
      <div class="ex-grid ex-gap">
        ${bars(
          Array.from({ length: 12 }, (_, i) => years.get(i + 1) || 0),
          true,
        )}
        ${bars(
          Array.from({ length: 24 }, (_, i) => hours.get(i) || 0),
          false,
        )}
      </div>
      <p class="ex-note">每月消息保留全年对照，点击柱形可切换月份。</p>`;
    for (const el of get('rhythm').querySelectorAll('.ex-hint')) el.dataset.default = el.textContent;
  }

  function rankings(list, interactive = false) {
    if (!list.length) return '<div class="ex-empty">暂无记录</div>';
    return `<div class="ex-rank">${list
      .map(([k, n]) => {
        const el = interactive ? 'button' : 'div';
        const attr = interactive ? `data-space="${esc(k)}" title="查看 ${esc(k)}"` : '';
        return `<${el} class="ex-line" ${attr} style="--length:${pct(n, list[0][1])}">
        <span>${esc(k)}</span><b title="${fmt(n)}">${compact(n)}</b></${el}>`;
      })
      .join('')}</div>`;
  }
  function work() {
    const key = get('metric').value;
    const top = projects
      .filter((p) => p[key])
      .sort((a, b) => b[key] - a[key])
      .slice(0, 8);
    get('work').innerHTML = rankings(
      top.map((p) => [p.w, p[key]]),
      true,
    );
    get('topn').textContent =
      (top.length ? `显示前 ${top.length} 个目录，点击名称可筛选。` : '') +
      (key === 't' && history && includesClaude() ? sessionNote : '');
  }
  function usageSummary(month, filtered) {
    // The Claude rollup already contains later per-session usage. Replace those rows, never add both.
    const combined = includesClaude() && !!claude && !filtered;
    const monthly = combined && !!month;
    const base = combined ? rows.filter((r) => r.product !== 'Claude Code') : rows;
    // Like the spectrum, count Cursor tokens but exclude its unmeasured cache.
    const cursorInput = sum(base.filter((r) => r.product === 'Cursor'), 'input');
    let read = sum(base, 'cached'),
      write = 0,
      raw = sum(base, 'input') - read,
      output = sum(base, 'o');
    if (combined) {
      const models = monthly ? claude.months[+month - 1] : claude.annual;
      for (const [input, cached, created, out = 0] of Object.values(models || {})) {
        raw += input; // Monthly input includes output.
        read += cached;
        write += created;
        output += out;
      }
    }
    // DSH includes cache writes in input. Only Claude reports them separately.
    const mixedWrites = combined && base.some((r) => r.product === 'DeepSeek Harness' && r.input);
    const inputLabel = combined && !mixedWrites ? '普通输入' : '其余输入';
    const parts = [
      ['缓存读取', read],
      [mixedWrites ? 'Claude Code 缓存写入' : '缓存写入', write],
    ];
    if (monthly) parts.push([inputLabel + '与输出', raw + output]);
    else parts.push([inputLabel, raw], ['输出', output]);
    const bySession = includesClaude() && history && !combined;
    return {
      total: raw + read + write + output,
      parts,
      label: monthly && history ? 'Token · 月度下限' : bySession ? 'Token · 可归属' : 'Token · 含缓存',
      note: !history
        ? ''
        : monthly
          ? monthlyNote
          : bySession
            ? sessionNote
            : combined
              ? '全年用量含 Claude Code 早期汇总。工作区和对话榜只统计能归到具体对话的用量。'
              : '',
      detail: monthly
        ? '月度汇总无法分开普通输入与输出，不计算缓存读取率。'
        : `缓存命中率 ${pct(read, raw + read + write - cursorInput)}。${cursorInput ? 'Cursor 未记录缓存，不计入分母。' : ''}`,
    };
  }
  function sources(active, usage) {
    const groups = freq(active.map((r) => r.src.join(' + ')));
    const amount = active.length;
    const colors = ['#7dc8c7', '#ffb579', '#b3c3df', '#e0aab6'];
    const rail = groups.map(([, n], i) => `<b style="flex:${n};background:${colors[i % 4]}"></b>`).join('');
    const key = groups
      .map(
        ([k, n], i) => `<span><i style="background:${colors[i % 4]}"></i>${esc(k)} <b>${fmt(n)}</b></span>`,
      )
      .join('');
    const zeroUsage = active.filter((r) => !r.t).length;
    get('devices').innerHTML = `
      <h4>日志来源 · ${fmt(amount)} 条活跃对话</h4>
      <div class="ex-rail">${rail}</div><div class="ex-source">${key}</div>
      <h4 class="ex-gap" style="margin-top:26px">用量构成 · Token</h4>
      ${rankings(usage.parts.filter((v) => v[1]).sort((a, b) => b[1] - a[1]))}
      <p class="ex-note">${usage.detail}${zeroUsage ? `${zeroUsage} 条活跃对话在所选期间没有可单独归属的用量记录。` : ''}</p>`;
  }
  function draw() {
    const month = get('month').value,
      space = get('space').value;
    const query = get('search').value.trim();
    const q = query.toLowerCase();
    const year = data.filter(
      (r) =>
        selectedProduct(r) &&
        (!space || r[1] === space) &&
        (!q || [r[0], r[1], r[2], ...r[5]].some((s) => s.toLowerCase().includes(q))),
    );
    const allMessages = year.flatMap((r) => r[3]);
    rows = year
      .map(([id, w, label, all, days, tags, src, product = 'Codex']) => {
        const messages = all.filter((m) => m[0].startsWith(month));
        let input = 0,
          cached = 0,
          o = 0;
        for (const [d, usage] of Object.entries(days)) {
          if (!d.startsWith(month)) continue;
          input += usage[0];
          cached += usage[1];
          o += usage[2];
        }
        const dates = messages.map((m) => m[0].slice(0, 4));
        return {
          id,
          w,
          label,
          tags,
          src,
          product,
          messages,
          dates,
          n: messages.length,
          a: new Set(dates).size,
          input,
          cached,
          o,
          t: input + o,
          u: input - cached + o,
        };
      })
      .filter((r) => r.n || r.t);
    const active = rows.filter((r) => r.n);
    const messages = active.flatMap((r) => r.messages);
    const list = Array.from(new Set(active.flatMap((r) => r.dates))).sort();
    const info = new Map();
    for (const r of rows) {
      if (!info.has(r.w)) info.set(r.w, { w: r.w, n: 0, t: 0, c: 0, d: new Set() });
      const p = info.get(r.w);
      p.n += r.n;
      p.t += r.t;
      p.c += Number(r.n > 0);
      r.dates.forEach((d) => p.d.add(d));
    }
    projects = Array.from(info.values(), (p) => ({ ...p, a: p.d.size }));
    get('scope').textContent = list.length
      ? `${opts.year} / ${date(list[0])} — ${date(list.at(-1))} · ${zone}`
      : `${opts.year} / 所选范围内没有消息`;
    const usage = usageSummary(month, space || q);
    get('usage-note').textContent = (query ? `正在筛选“${query}”匹配的对话。` : '') + usage.note;
    const stats = [
      ['用户消息', messages.length],
      ['主对话', active.length],
      ['活跃日', list.length],
      ['工作区', projects.filter((p) => p.n).length],
      [usage.label, usage.total || (active.length ? null : 0)],
    ];
    get('stats').innerHTML = stats
      .map(
        (
          [name, n],
          i,
        ) => `<div><strong title="${n === null ? '缺少用量记录' : fmt(n)}">${n === null ? '—' : i === 4 ? compact(n) : fmt(n)}</strong>
      <span class="ex-note">${name}</span></div>`,
      )
      .join('');
    calendar(messages, allMessages, month);
    work();
    sources(active, usage);
    const products = freq(active.map((r) => r.product));
    const models = freq(messages.map(([, model]) => (model && model !== '未知' ? model : '未归属')));
    get('topics').innerHTML = `<h3><i>03</i>工具与模型</h3>
      <div class="ex-grid ex-gap">
        <div><h4>工具分布 · 活跃对话数</h4>${rankings(products)}<p class="ex-note">每段对话只计一次。模型按消息统计，一段对话可以使用多个模型。</p></div>
        <div><h4>模型分布 · 消息数</h4>${rankings(models.slice(0, 9))}
         ${models.length > 9 ? `<details><summary>其余 ${models.length - 9} 个模型</summary>${rankings(models.slice(9))}</details>` : ''}</div>
      </div>`;
    page = 0;
    table();
  }
  function table() {
    const k = get('sort').value;
    const list = rows.slice().sort((a, b) => b[k] - a[k]);
    const pageSize = 12,
      pages = Math.ceil(list.length / pageSize);
    page = Math.min(Math.max(0, page), Math.max(pages - 1, 0));
    const start = page * pageSize,
      part = list.slice(start, start + pageSize);
    const columns = [
      ['n', '消息'],
      ['a', '活跃日'],
      ['t', '总 Token'],
      ['cache', '缓存读取率'],
      ['o', '输出'],
      ['u', 'Token（不含缓存读取）'],
    ];
    get('total').textContent =
      `共 ${fmt(list.length)} 条记录，按${get('sort').selectedOptions[0].textContent}从高到低排列。搜索同步筛选总览。` +
      (history && includesClaude() ? 'Claude Code 早期汇总未分摊，缺少用量的对话用横线标记。' : '');
    const tr = part
      .map((r) => {
        const cells = columns
          .map(([key]) => {
            const value =
              key === 'cache'
                ? pct(r.cached, r.input)
                : !r.t && ['t', 'o', 'u'].includes(key)
                  ? '—'
                  : fmt(r[key]);
            return `<td class="${key === k ? 'ex-highlight' : ''}">${value}</td>`;
          })
          .join('');
        const tone = PRODUCTS[r.product]?.key || 'codex';
        const badge = `<span class="ex-product-label ex-${tone}">${esc(r.product)}</span>`;
        return `<tr><td>${esc(r.label)}<small>${badge}${esc(r.w)} / ${esc(r.id)}</small></td>${cells}</tr>`;
      })
      .join('');
    get('rows').innerHTML = list.length
      ? `<div class="ex-table" tabindex="0"><table>
      <thead><tr><th>对话 / 产品 / 短 ID</th>${columns.map(([, name]) => `<th>${name}</th>`).join('')}</tr></thead>
      <tbody>${tr}</tbody></table></div>`
      : '<div class="ex-empty">没有匹配的对话，请更换关键词或筛选条件。</div>';
    get('pages').textContent = pages ? `${page + 1} / ${pages}` : '0 / 0';
    get('first').disabled = get('back').disabled = !page;
    get('next').disabled = page + 1 >= pages;
  }
  for (const el of dialog.querySelectorAll('[data-go]')) el.onclick = () => goto(el.dataset.go);
  get('product').onchange = () => {
    setWorkspaces(get('space').value);
    draw();
  };
  get('space').onchange = get('month').onchange = draw;
  get('metric').onchange = work;
  get('search').oninput = () => {
    const top = get('search').getBoundingClientRect().top;
    draw();
    area.scrollTop += get('search').getBoundingClientRect().top - top;
  };
  get('sort').onchange = () => {
    page = 0;
    table();
  };
  get('reset').onclick = () => {
    get('product').value = get('month').value = get('search').value = '';
    setWorkspaces();
    get('metric').value = 'n';
    get('sort').value = 't';
    draw();
  };
  get('projects').addEventListener('click', (event) => {
    const el = event.target.closest('[data-space]');
    if (!el) return;
    get('space').value = el.dataset.space;
    draw();
    goto('home');
  });
  get('rhythm').onclick = (event) => {
    const el = event.target.closest('[data-month]');
    if (!el) return;
    get('month').value = get('month').value === el.dataset.month ? '' : el.dataset.month;
    draw();
    goto('home');
  };
  const readout = (event) => {
    const el = event.target.closest('[data-readout]');
    if (!el) return;
    const target = get(el.dataset.readout);
    target.textContent =
      event.type === 'pointerout' && event.pointerType === 'mouse' ? target.dataset.default : el.dataset.note;
  };
  for (const event of ['pointerover', 'pointerout', 'focusin'])
    get('rhythm').addEventListener(event, readout);
  for (const [id, delta] of [
    ['first', 0],
    ['back', -1],
    ['next', 1],
  ]) {
    get(id).onclick = () => {
      page = delta ? page + delta : 0;
      table();
      goto('table');
    };
  }
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      dialog.close();
    }
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog.close();
  });
  dialog.querySelector('.ex-close').onclick = () => dialog.close();
  for (const event of ['wheel', 'keydown', 'touchstart', 'touchmove', 'touchend'])
    dialog.addEventListener(event, (e) => e.stopPropagation());
  get('search').value = opts.query || '';
  setWorkspaces(opts.space);
  draw();
  document.body.appendChild(dialog);
  dialog.showModal();
  if (opts.query || opts.space) goto('table');
  return dialog;
}
