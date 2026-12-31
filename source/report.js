import { unfoldLetter } from './letter';
import { rhythmGrid, palette, calendarColumns } from './calendar';
import { drawBackdrop } from './backdrop';
import { spectrum, bindUsage, animateUsage } from './usage';
import { bindTowers } from './towers';
import { flightTime } from './flight';
import { world } from './world';
import { soundtrack } from './sound';
import { compute, fmt, pad, esc, dateText, amount, productLabel, MIXED } from './stats';
import { openExplorer } from '../explorer';
import { poster } from './poster';
import { devicePicker, bindDevicePicker } from './devices';
const $ = (id) => document.getElementById(id),
  s = compute(data, claude, modelUsage, report),
  usage = spectrum(s.tools, modelUsage, claude, modelCache),
  playFlight = soundtrack($('music'), $('sound'));
const note = report.letter || '';
const quotes = note && !report.demo && Array.isArray(report.quotes) && report.quotes.length === 3
  ? report.quotes : null;
// Page numbers follow the visible chapters. Flight positions stay fixed even
// when the optional stop between the satellites and the envelope is absent.
const chapters = [
  { title: '发射', stage: 0, seconds: 6 },
  { title: '星群', stage: 1, seconds: 10 },
  { title: '时钟', stage: 2, seconds: 10 },
  { title: '航迹', stage: 3, seconds: 12 },
  { title: '空间站', stage: 4, seconds: 12 },
  { title: '光谱', stage: 5, seconds: 18 },
  { title: '卫星', stage: 6, seconds: 12 },
];
if (quotes) chapters.push({ title: '原话', stage: 6.5, seconds: 14 });
if (note) chapters.push({ title: '来信', stage: 7, seconds: 10 });
chapters.push({ title: '抵达', stage: 8, seconds: 0 });
const chapter = (name) => chapters.findIndex(({ title }) => title === name);
const last = chapters.length - 1,
  letter = chapter('来信'),
  quotePage = chapter('原话'),
  destinations = { '#devices': chapter('卫星'), '#workspaces': chapter('空间站') },
  spectrumPage = chapter('光谱'),
  calendar = chapter('航迹'),
  firstMonth = s.months[10] ? 10 : s.peakMonth;
if (note) destinations['#letter'] = letter;
if (quotes) destinations['#quotes'] = quotePage;
document.title = s.year + ' · AI Token Annual Report' + (report.demo ? ' · 模拟数据' : '');
s.demo = report.demo;
s.deviceCount = Math.max(1, devices.length);
s.hasLetter = !!note;
s.hasQuotes = !!quotes;
const signatory = note.trim().split('\n').at(-1)?.trim();
const sender = ['GPT','Claude','ChatGPT'].includes(signatory) ? signatory : '编程助手';
const svg = (path, size = 24) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${path}"/></svg>`;
const right = svg('M3 12h17M14 5l7 7-7 7'),
  left = svg('M21 12H4M10 5l-7 7 7 7'),
  mini = svg('M5 12h14m-5-5 5 5-5 5', 18),
  star = '<span class="spark">✦</span>';
const paired = s.tools.length > 1;
// Spectrum tabs: the combined view first, then one tab per product.
const productAtHash = (hash) => s.tools.findIndex((t) => hash === '#usage-' + t.key);
const productTab = (hash) => paired ? productAtHash(hash) + 1 : 0;
const usageHash = (hash) => hash === '#usage' || productAtHash(hash) >= 0;
const helpers = ['', '一个编程助手', '两个编程助手', '三个编程助手', '四个编程助手'];
let index = usageHash(location.hash) ? spectrumPage : destinations[location.hash] ?? 0,
  month = firstMonth,
  hour = s.peakHour,
  monthsPaused = false,
  monthTimer,
  productIndex = productTab(location.hash),
  usageMonth = -1,
  byMessages = !usage.hasTokens(productIndex),
  showCache = false,
  port = 0,
  paused = false,
  automatic = false,
  autoTimer,
  scene;
$('voyage').classList.toggle('paired', paired);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cover =
  () => `<div class="coverTop"><div class="overline">${s.year}${report.demo ? ' · 模拟数据' : ''}</div><h1>你的年度飞行日志</h1><div class="orn">${star}</div>${paired ? `<div class="cover-tools">${s.tools.map((t) => `<span style="--tool:${t.color}">${esc(t.name)}</span>`).join('')}</div>` : ''}</div>
<div class="coverFoot"><p>这一年，你和 ${paired ? helpers[s.tools.length] || '多个编程助手' : s.productName} 一起度过了 <b>${s.daily.length}</b> 天</p>
<button class="ivory" data-fn="go">点火升空 ${right}</button></div><span class="sr">${s.year} 年度报告</span>`;
const button = (fn, label) => `<button class="link" data-fn="${fn}">${label} ${mini}</button>`;
const kicker = (label) => `<div class="kicker">${star} ${label}</div>`;
const big = (value, unit) => `<div class="figure">${value}<small>${unit}</small></div>`;
function monthStory(m) {
  const inMonth = ([day]) => +day.slice(0, 2) === m + 1;
  if (!s.months[m]) return '还没有找到这个月的对话记录。';
  const days = s.daily.filter(inMonth);
  const peak = days.reduce((a, b) => a[1] >= b[1] ? a : b);
  return `这个月活跃了 ${days.length} 天，${dateText(peak[0])} 最多，发出了 ${fmt(peak[1])} 条消息。`;
}

function bars(fn, values, selected) {
  const byMonth = fn === 'compare';
  const max = byMonth ? s.months[s.peakMonth] : s.hours[s.peakHour];
  return values
    .map((count, i) => {
      const label = (byMonth ? i + 1 + ' 月' : i + ' 点') + ' · ' + fmt(count) + ' 条';
      const height = count ? Math.max(3, (100 * count) / (max || 1)) : 0;
      return `<button data-fn="${fn}" data-n="${i}" aria-pressed="${i === selected}" title="${label}" aria-label="${label}"><i style="height:${height}%"></i>${byMonth ? '<span>' + (i + 1) + '</span>' : ''}</button>`;
    })
    .join('');
}

const sum = (values) => values.reduce((a, b) => a + b, 0);
const logs = devices.length ? [...devices] : [['本机', data.length, s.months]];
if (logs.length > 1) logs.push(['合并后', data.length, s.months]);
const merged = logs.length - 1;
let source = merged,
  pickedMonth = -1;
function satellites() {
  const [, threads, months] = logs[source];
  const peak = months.indexOf(Math.max(...months)),
    m = pickedMonth < 0 ? peak : pickedMonth;
  return `${kicker('卫星 · 设备日志')}<h2>沿途留下的记录</h2>
 ${devicePicker(logs, source)}
 <p>${fmt(threads)} 段对话　·　<strong>${fmt(sum(months))}</strong> 条消息</p>
 <div class="meter comparison" role="group" aria-label="每月消息数，点选月份进行对比">${bars('compare', months, m)}</div>`;
}
function nightRecord() {
  if (!night) return '';
  const moon = svg('M20.7 13.3A9 9 0 0 1 10.5 3.2a9 9 0 1 0 10.2 10.1Z', 16);
  return `<aside class="night-record" title="按 ${s.zone} 23:00 至次日 07:00 前发送的消息计算">
    <div>${moon}夜间最晚的消息 <time>${dateText(night.day)} · ${esc(night.time)}</time></div>
    <span>你在 <b>${esc(night.directory)}</b> 使用了 ${esc(night.product)}${night.topic && night.topic !== '未分类' ? '，话题是“' + esc(night.topic) + '”' : ''}。</span>
  </aside>`;
}
function calendarWall() {
  return `<section class="rhythm">
    <div class="rhythm-caption"><span>工作节奏</span>
      <span class="rhythm-key" aria-hidden="true">少 ${palette.map((c) => `<i style="background:${c}"></i>`).join('')} 多</span>
      <span class="rhythm-note"></span>
    </div>
    <div class="rhythm-grid" style="--weeks:${calendarColumns(s.year)}" role="img" aria-label="全年消息热力图，按周一到周日排列">${rhythmGrid(s.daily, month, s.year)}</div>
  </section>`;
}
function make() {
  const a = s.areas[port];
  switch (index) {
    case 0:
      return cover();
    case 1:
      return `${kicker('星群 · 相遇的日子')}<h2>你点亮了这片星群</h2>
 ${big(fmt(s.daily.length), '天')}
 <p>${s.daily.length > 1 ? '从 ' + dateText(s.daily[0][0]) + ' 到 ' : ''}${dateText(s.daily.at(-1)[0])}，<br>你在 ${fmt(data.length)} 段对话里发出了 <strong>${fmt(s.count)}</strong> 条消息。</p>${s.streak > 1 ? `<p>最长的一次，连续 <strong>${s.streak}</strong> 天没有间断。</p>` : ''}
 ${paired ? `<div class="sky-key">${s.tools.filter((tool) => tool.only).map((tool) => `<span style="--star:${tool.color}">仅 ${productLabel(tool.name)} · ${tool.only} 天</span>`).join('')}<span style="--star:${MIXED.color}">${s.tools.length > 2 ? '同日并用' : '都用过'} · ${s.overlap} 天</span></div>` : '<div class="annotation">一颗星代表一天，消息越多，星星越大</div>'}`;
    case 2:
      return `${kicker('时钟 · 一天的节奏')}<h2>${hour === s.peakHour ? '这是你最忙的一小时' : '换个时间看看'}</h2>
 ${big(pad(hour) + ':00', '')}
 <p>这一年，你在这个时段发出了 <strong>${fmt(s.hours[hour])}</strong> 条消息。<br>${hour === s.peakHour ? '占全年消息的 ' + ((s.hours[hour] * 100) / s.count).toFixed(1) + '%。' : '全年最密集的是 ' + pad(s.peakHour) + ' 点到 ' + pad(s.peakHour + 1) + ' 点。'}</p>
 <div class="meter" aria-label="查看每小时消息数">${bars('hour', s.hours, hour)}</div><div class="ticks">00 <span>06</span><span>12</span><span>18</span>23</div>
 ${nightRecord()}`;
    case 3:
      return `${kicker('航迹 · 十二个月')}<h2>${month === s.peakMonth ? '消息最多的是 ' + (month + 1) + ' 月' : month + 1 + ' 月的航迹'}</h2>
 ${big(fmt(s.months[month]), '条消息')}
 <p>${esc(monthStory(month))}</p>
 <p>全年最忙的一天是 <strong>${dateText(s.peak[0])}</strong>，共 ${s.peak[1]} 条。</p>
 <div class="months month-picker" role="group" aria-label="选择月份">${s.months.map((n, i) => `<button aria-label="${i + 1}月" data-fn="month" data-n="${i}" aria-pressed="${month === i}">${i + 1}</button>`).join('')}</div>
 <div class="month-info"><span>点击月份查看</span><button data-fn="cycle" aria-pressed="${!monthsPaused}"></button></div>
 ${calendarWall()}`;
    case 4:
      return `${kicker('空间站 · 常去的工作区')}<h2>你到过 ${s.areas.length} 个工作区</h2>
 <p class="workspace-caption">${scene ? '一栋楼，就是一个工作区。<br>你来得越勤，它就长得越高。' : '按活跃天数排列，点选可查看对应的对话。'}</p>
 <div class="ports">${s.areas
   .slice(0, 5)
   .map(
     ([w, n], i) =>
       `<button aria-pressed="${port === i}" data-fn="port" data-n="${i}" aria-label="${esc(w)}，活跃 ${n} 天"><span>${esc(w.split(' · ')[0])}</span><i><b style="width:${(n * 100) / s.areas[0][1]}%"></b></i><span>${n} 天</span></button>`,
   )
   .join('')}</div>
 ${button('portDetail', '<span>查看 ' + esc(a[0].split(' · ')[0]) + ' 的对话</span>')}`;
    case 5:
      return usage(usageMonth, byMessages, productIndex, showCache);
    case 6:
      return satellites();
    case quotePage:
      return `<h2 class="overline">年度原话</h2>${quotes.map((line) =>
        `<blockquote>${esc(line)}</blockquote>`).join('')}`;
    case letter:
      return `${kicker('来信 · 岁末')}<h2>有一封信，<br>想在年末交给你。</h2>
      <div class="postscript">来自 ${sender}　·　${report.year} 年${report.demo ? '　·　模拟数据' : ''}</div>
      <button class="ivory" data-fn="openLetter">拆开这封信 ${right}</button>`;
    case last:
      return `<div class="ending"><div class="overline future">${s.year + 1}</div><h2>下一站，想去哪儿？</h2><p>谢谢你在这 ${s.daily.length} 天里留下的记录。</p>
 <div class="ending-stats">${[
   [fmt(s.count), '条消息'],
   [amount(s.total).replace(' ', ''), 'Token'],
   [fmt(s.modelCount), '个模型'],
 ]
   .map(([n, label]) => `<div><b>${n}</b><span>${label}</span></div>`)
   .join('')}</div></div>
 <div class="coverFoot"><button class="ivory" data-fn="poster">保存年度海报 ${svg('M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4', 20)}</button>
 <button class="again" data-fn="replay">再飞一次</button></div>`;
  }
}
function paint(instant = false, arrival = 0) {
  $('page').className = index === quotePage ? 'page-quotes' : 'page' + chapters[index].stage;
  $('page').innerHTML = index === 0 || index === last ? make() : '<article>' + make() + '</article>';
  if (index === quotePage && quotes.some((line) => Array.from(line).length > 20))
    $('page').classList.add('long-quotes');
  if (index === letter) {
    $('page').insertAdjacentHTML('beforeend','<button class="envelope-hit" data-fn="openLetter" aria-label="打开信封" tabindex="-1"></button>');
  }
  if (index === spectrumPage && !reduced)
    animateUsage($('page'), instant ? 0 : (arrival || 210) + 210, !instant);
  if (!instant && !reduced) {
    const seq = $('page').querySelectorAll(index === 0 || index === last ? '#page>div' : 'article>*');
    seq.forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, translate: '0 15px', filter: 'blur(6px)' },
          { opacity: 1, translate: '0 0', filter: 'blur(0px)' },
        ],
        {
          duration: 680,
          delay: i * 108 + (arrival || (index === 0 ? 90 : 210)),
          fill: 'backwards',
          easing: 'ease-out',
        },
      ),
    );
  }
}
// Keep the month controls mounted so their keyboard focus and hit targets
// stay put while only the date, copy, figure and the WebGL marker change.
const monthDelay = 5500;
function scheduleMonth() {
  clearTimeout(monthTimer);
  if (index !== calendar || paused || document.hidden) return;
  const control = $('page').querySelector('[data-fn=cycle]');
  control.setAttribute('aria-pressed', String(!monthsPaused));
  control.innerHTML = monthsPaused
    ? svg('M6 4v16l13-8z', 13) + '继续轮播'
    : svg('M8 5v14M16 5v14', 13) + '暂停轮播';
  const picker = $('page').querySelector('.month-picker');
  picker.classList.toggle('cycling', !monthsPaused);
  picker.style.setProperty('--interval', monthDelay + 'ms');
  // Restart the underline after a repeat click or returning to the tab.
  for (const animation of picker.getAnimations({ subtree: true })) {
    if (animation.animationName === 'month-progress') animation.currentTime = 0;
  }
  if (monthsPaused) return;
  monthTimer = setTimeout(() => {
    if (index === calendar && !paused && !document.hidden) selectMonth((month + 1) % s.months.length);
  }, monthDelay);
}
function selectMonth(n) {
  const panel = $('page').querySelector('article');
  if (month !== n) {
    panel.querySelectorAll('.rhythm-grid .is-current').forEach((el) => el.classList.remove('is-current'));
    panel
      .querySelectorAll(`.rhythm-grid [data-month="${n}"]`)
      .forEach((el) => el.classList.add('is-current'));
  }
  month = n;
  const title = panel.querySelector('h2'),
    count = panel.querySelector('.figure'),
    note = panel.querySelector('p');
  title.textContent = month === s.peakMonth ? '消息最多的是 ' + (month + 1) + ' 月' : month + 1 + ' 月的航迹';
  count.firstChild.nodeValue = fmt(s.months[n]);
  note.textContent = monthStory(n);
  panel
    .querySelectorAll('[data-fn=month]')
    .forEach((el, i) => el.setAttribute('aria-pressed', String(n === i)));
  if (!reduced)
    for (const el of [title, count, note]) {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { opacity: 0.2, translate: '0 6px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 450, easing: 'ease-out' },
      );
    }
  scene?.render();
  scheduleMonth();
}
function setAuto(on) {
  automatic = on;
  clearTimeout(autoTimer);
  $('auto').setAttribute('aria-pressed', on);
  $('auto').innerHTML =
    (on ? svg('M8 5v14M16 5v14', 17) : svg('M6 4v16l13-8z', 17)) +
    '<span>' +
    (on ? '暂停播放' : '自动播放') +
    '</span>';
  $('auto').title = on ? '暂停播放' : '自动播放';
  $('auto').setAttribute('aria-label', $('auto').title);
  const bar = $('track').firstElementChild;
  bar.getAnimations().forEach((a) => a.cancel());
  if (!on) return;
  if (index === last) {
    move(0);
    return;
  }
  const delay = chapters[index].seconds * 1000;
  bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
    duration: delay,
  });
  autoTimer = setTimeout(() => {
    if (index === letter) openLetter();
    else move(index + 1);
  }, delay);
}
const station = bindTowers(
  $('voyage'),
  s.areas,
  () => index === 4 && !paused && !document.hidden,
  () => scene,
  selectPort,
);
function selectPort(n) {
  setAuto(false);
  port = n;
  $('page')
    .querySelectorAll('.ports button')
    .forEach((el, i) => el.setAttribute('aria-pressed', i === n));
  $('page').querySelector('[data-fn="portDetail"] span').textContent =
    '查看 ' + s.areas[n][0].split(' · ')[0] + ' 的对话';
  scene?.render();
}
function move(to, manual = false) {
  if (paused) return;
  if (manual) setAuto(false);
  if (to === 0) {
    port = 0;
    source = merged;
    productIndex = 0;
    pickedMonth = usageMonth = -1;
    byMessages = showCache = false;
    month = firstMonth;
    hour = s.peakHour;
  }
  if (to < 0 || to >= chapters.length) return;
  clearTimeout(monthTimer);
  if (to === calendar && index !== calendar) {
    month = firstMonth;
    monthsPaused = false;
  }
  station.clear();
  const duration = flightTime(chapters[index].stage, chapters[to].stage);
  playFlight(index, to);
  const arrival = scene ? duration * 580 : 0;
  if (arrival && !reduced && !document.querySelector('.departing')) {
    const echo = document.createElement('div');
    echo.className = $('page').className + ' departing';
    echo.setAttribute('aria-hidden', 'true');
    echo.inert = true;
    echo.innerHTML = $('page').innerHTML;
    $('voyage').append(echo);
    const out = echo.animate(
      [{ opacity: 1 }, { opacity: 0, filter: 'blur(5px)', transform: 'translateY(-10px)' }],
      { duration: 370, easing: 'ease-in', fill: 'forwards' },
    );
    out.onfinish = () => echo.remove();
  }
  index = to;
  $('voyage').dataset.scene = to === quotePage ? 'quotes' : chapters[to].stage;
  $('back').disabled = !to;
  $('next').disabled = to === last;
  $('number').innerHTML = pad(to + 1) + ' <i></i> ' + pad(chapters.length);
  Array.from($('rail').children).forEach((b, i) =>
    b.setAttribute('aria-current', +b.dataset.idx === index ? 'step' : 'false'),
  );
  if (!scene && !reduced && to !== 0)
    $('curtain').animate([{ opacity: 0.0 }, { opacity: 0.66, offset: 0.13 }, { opacity: 0 }], {
      duration: 1000,
      easing: 'ease-out',
    });
  paint(false, arrival);
  scheduleMonth();
  setAuto(automatic && index < last);
  if (!scene) fallback();
}
function details(query = '', space = '') {
  setAuto(false);
  showDialog(openExplorer(data, { query, space, claude, year: s.year, zone: s.zone, demo: report.demo }));
}
function openLetter() {
  if (!note || paused) return;
  setAuto(false);
  return showDialog(unfoldLetter(note, report.year, report.demo, scene?.envelopePose()));
}
async function showDialog(dialog) {
  station.clear();
  paused = true;
  clearTimeout(monthTimer);
  try {
    const dlg = await dialog;
    await new Promise((resolve) => dlg.addEventListener('close', resolve, { once: true }));
  } finally {
    paused = false;
    scheduleMonth();
    scene?.render();
  }
}
$('back').innerHTML = left;
$('next').innerHTML = right;
$('rail').innerHTML = chapters
  .map(({ title }, i) => `<button aria-label="${title}" data-idx="${i}"><span>${title}</span></button>`)
  .join('');
$('rail').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) move(+b.dataset.idx, true);
};
$('explore').onclick = () => details();
$('brand').onclick = () => move(0, true);
$('next').onclick = () => move(index + 1, true);
$('back').onclick = () => move(index - 1, true);
$('auto').onclick = () => {
  if (!automatic && index === 0) move(1);
  setAuto(!automatic);
};
bindUsage($('page'));
// Keep the calendar mounted. Pointer movement changes just the readout.
function rhythmReadout(e) {
  const wall = $('page').querySelector('.rhythm');
  if (!wall) return;
  const cell = e.target.closest('.rhythm i[data-day]');
  wall.classList.toggle('reading', Boolean(cell));
  wall.querySelector('.rhythm-note').textContent = cell?.dataset.note || '';
}
$('page').addEventListener('pointerover', rhythmReadout);
$('page').addEventListener('pointerdown', rhythmReadout);
$('page').addEventListener('pointerout', (e) => {
  if (e.pointerType === 'touch') return;
  const wall = e.target.closest('.rhythm');
  if (wall && !wall.contains(e.relatedTarget)) wall.classList.remove('reading');
});
const toggleDevices = bindDevicePicker($('page'));
$('page').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const fn = b.dataset.fn,
    n = +b.dataset.n;
  setAuto(false);
  if (fn === 'devices') return toggleDevices(b);
  if (fn === 'cacheToggle') {
    const section = $('page').querySelector('.distribution');
    showCache = section.classList.toggle('show-cache');
    b.setAttribute('aria-pressed', String(showCache));
    b.textContent = showCache ? '查看占比' : '查看缓存命中率';
    return;
  }
  if (fn === 'go') return move(1);
  if (fn === 'replay') return move(0);
  if (fn === 'portDetail') return details('', s.areas[port][0]);
  if (fn === 'openLetter') return openLetter();
  if (fn === 'details') return details();
  if (fn === 'poster') return showDialog(poster(s));
  let before;
  if (fn === 'source') {
    before = [...document.querySelectorAll('.comparison i')].map((el) => el.getBoundingClientRect().height);
    source = n;
  }
  if (fn === 'compare') pickedMonth = pickedMonth === n ? -1 : n;
  if (fn === 'product') {
    productIndex = n;
    // A product without local token counters opens on its message view.
    if (!usage.hasTokens(n)) byMessages = true;
  }
  if (fn === 'usageMonth') usageMonth = n === usageMonth ? -1 : n;
  if (fn === 'usageMode') byMessages = n === 1;
  if (fn === 'hour') hour = n;
  if (fn === 'cycle') {
    monthsPaused = !monthsPaused;
    scheduleMonth();
    return;
  }
  if (fn === 'month') {
    selectMonth(n);
    return;
  }
  if (fn === 'port') {
    selectPort(n);
    station.row(b);
    return;
  }
  const focus = b.matches(':focus-visible');
  paint(true);
  scene?.render();
  if (before && !reduced)
    document.querySelectorAll('.comparison i').forEach((el, i) =>
      el.animate([{ height: before[i] + 'px' }, { height: el.style.height }], {
        duration: 480,
        easing: 'ease-in-out',
      }),
    );
  if (fn === 'source' && b.getAttribute('role') === 'menuitemradio')
    $('page').querySelector('[data-fn="devices"]').focus({ preventScroll: true });
  else if (focus)
    $('page')
      .querySelector('[data-fn="' + fn + '"]' + (Number.isFinite(n) ? '[data-n="' + n + '"]' : ''))
      .focus();
});
let wheelAt = 0,
  wheelSum = 0,
  prevAt = 0,
  touch;
window.addEventListener(
  'wheel',
  (e) => {
    if (paused || e.ctrlKey || $('page').querySelector('.device-menu:not([hidden])') || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const now = performance.now(),
      dt = now - prevAt;
    prevAt = now;
    if (now - wheelAt < 1050 || (dt < 100 && Math.abs(e.deltaY) < 8 && now - wheelAt < 1440)) return;
    if (dt > 190) wheelSum = 0;
    wheelSum += e.deltaY * (e.deltaMode === 1 ? 24 : 1);
    if (Math.abs(wheelSum) > 48) {
      move(index + Math.sign(wheelSum), true);
      wheelAt = now;
      wheelSum = 0;
    }
  },
  { passive: true },
);
window.addEventListener('keydown', (e) => {
  if (paused || e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space' && document.activeElement.tagName !== 'BUTTON') {
    e.preventDefault();
    setAuto(!automatic);
  }
  if (e.key === 'Home') move(0, true);
  if (e.key === 'End') move(last, true);
  if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) move(index - 1, true);
  if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) move(index + 1, true);
});
$('voyage').addEventListener('touchstart', (e) => (touch = e.touches.length === 1 && !e.target.closest('.device-picker') ? e.touches[0] : null), {
  passive: true,
});
$('voyage').addEventListener('touchend', (e) => {
  if (!touch || paused) return;
  const dx = touch.clientX - e.changedTouches[0].clientX,
    dy = touch.clientY - e.changedTouches[0].clientY;
  touch = null;
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 46) move(index + Math.sign(dx), true);
  else if (Math.abs(dy) > 46) move(index + Math.sign(dy), true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setAuto(false);
  scheduleMonth();
});
function fallback() {
  $('voyage').classList.add('static');
  const caption = $('page').querySelector('.workspace-caption');
  if (caption) caption.textContent = '按活跃天数排列，点选可查看对应的对话。';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const scale = Math.min(devicePixelRatio, 2, 2200 / Math.max(innerWidth, innerHeight));
  canvas.width = Math.round(innerWidth * scale);
  canvas.height = Math.round(innerHeight * scale);
  // Share the unobstructed spectrum backdrop on browsers without WebGL.
  drawBackdrop(canvas, s.year, index === quotePage ? spectrumPage : chapters[index].stage);
  $('backup').replaceChildren(canvas);
}
window.addEventListener('resize', () => {
  if (!scene) fallback();
});
$('cosmos').addEventListener('unsupported', () => {
  station.clear();
  scene = null;
  fallback();
});
try {
  scene = world($('cosmos'), s, () => ({
    index: chapters[index].stage,
    month,
    memo: 0,
    hour,
    port: station.preview >= 0 ? station.preview : port,
    signal: source < devices.length ? source : -1,
    paused,
  }));
} catch (err) {
  console.warn('Canvas unavailable', err);
}
move(index);
window.addEventListener('hashchange', () => {
  if (destinations[location.hash] != null) move(destinations[location.hash], true);
  if (usageHash(location.hash)) {
    usageMonth = -1;
    productIndex = productTab(location.hash);
    byMessages = !usage.hasTokens(productIndex);
    move(spectrumPage, true);
  }
});
