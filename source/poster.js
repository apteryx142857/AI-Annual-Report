import { amount, fmt } from './stats';
import { drawBackdrop } from './backdrop';
import background from './art/poster.webp';

const serif = 'Baskerville, "Times New Roman", "Songti SC", STSong, serif';

function warmInk(ctx, top, bottom) {
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, '#fffcec');
  gradient.addColorStop(0.6, '#ffebc5');
  gradient.addColorStop(1, '#ffc383');
  return gradient;
}

function posterYear(ctx, year, w, h, baseline) {
  const size = w / 3;
  const tracking = size * 0.04;
  const y = h * baseline;
  ctx.save();
  ctx.font = size + 'px ' + serif;
  ctx.textAlign = 'center';
  ctx.letterSpacing = tracking + 'px';
  ctx.fillStyle = warmInk(ctx, y - size * 0.7, y);
  ctx.fillText(String(year), (w + tracking) / 2, y, w * 0.88);
  ctx.restore();
}

// Only aggregate figures belong on the shareable card.
export async function poster(stats) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 2160;
  const x = c.getContext('2d');
  const mid = c.width / 2;
  const sans = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  const gold = '#ffd6a7';
  const paper = '#fff6e6';
  // A text-free render of the launch scene. No user data is baked into it.
  const photo = new Image();
  photo.src = background;
  try {
    await photo.decode();
    x.drawImage(photo, 0, 0, c.width, c.height);
    posterYear(x, stats.year, c.width, c.height, 0.482);
  } catch {
    drawBackdrop(c, stats.year, 0, posterYear);
  }

  const shade = x.createLinearGradient(0, 0, 0, c.height);
  shade.addColorStop(0, '#03091150');
  shade.addColorStop(0.32, '#03091100');
  shade.addColorStop(0.69, '#02091900');
  shade.addColorStop(0.8, '#0209199c');
  shade.addColorStop(1, '#020918e6');
  x.fillStyle = shade;
  x.fillRect(0, 0, c.width, c.height);
  x.textAlign = 'center';
  function print(text, cx, y, font, color, tracking = 0, maxWidth = 920) {
    x.font = font;
    x.letterSpacing = tracking + 'px';
    x.fillStyle = color;
    x.fillText(text, cx + tracking / 2, y, maxWidth);
  }
  function glint(cx, cy, size) {
    x.save();
    x.translate(cx, cy);
    x.scale(size, size);
    x.fillStyle = gold;
    x.shadowColor = '#ffbf69aa';
    x.shadowBlur = size;
    x.beginPath();
    x.moveTo(0, -1);
    for (let i = 0; i < 4; i++) {
      x.quadraticCurveTo(0.07, -0.07, 1, 0);
      x.rotate(Math.PI / 2);
    }
    x.fill();
    x.restore();
  }

  print('AI Token Annual Report' + (stats.demo ? ' · 模拟数据' : ''), mid, 164, '46px ' + serif, gold, 4);
  print('全年 Token 总量', mid, 307, '43px ' + serif, paper, 5);
  const [value, unit] = amount(stats.total).split(' ');
  const numberFont = '212px ' + serif;
  const unitFont = '86px ' + serif;
  x.font = numberFont;
  x.letterSpacing = '-4px';
  const width = Math.min(x.measureText(value).width, 785);
  x.font = unitFont;
  x.letterSpacing = '0px';
  const unitWidth = unit ? x.measureText(unit).width : 0;
  const gap = unit ? 18 : 0;
  const gradient = warmInk(x, 365, 538);
  x.save();
  x.shadowColor = '#fca44a40';
  x.shadowBlur = 30;
  print(value, mid - (unitWidth + gap) / 2, 520, numberFont, gradient, -4, width);
  if (unit) print(unit, mid + (width + gap) / 2, 514, unitFont, gradient);
  x.restore();
  glint(mid, 615, 22);

  const line = x.createLinearGradient(72, 0, 1008, 0);
  line.addColorStop(0, '#ffd6a700');
  line.addColorStop(0.5, '#ffd6a7b0');
  line.addColorStop(1, '#ffd6a700');
  x.fillStyle = line;
  x.fillRect(72, 1725, 434, 2);
  x.fillRect(574, 1725, 434, 2);
  glint(mid, 1726, 17);
  const fields = [
    [fmt(stats.count), '消息总数'],
    [fmt(stats.modelCount), '尝试过的模型'],
    [fmt(stats.daily.length), '活跃天数'],
  ];
  fields.forEach(([n, label], i) => {
    const cx = 220 + 320 * i;
    print(n, cx, 1890, '99px ' + serif, gold, -1, 286);
    print(label, cx, 1975, '36px ' + sans, paper, 2);
    if (i < 2) glint(cx + 160, 1854, 7);
  });

  const url = c.toDataURL('image/png');
  const dlg = document.createElement('dialog');
  dlg.id = 'share';
  dlg.setAttribute('aria-label', stats.year + ' 年度海报');
  dlg.innerHTML = '<img><div><button type="button">关闭</button><a>保存图片</a></div>';
  dlg.querySelector('a').download = 'AI-Token-Annual-Report-' + stats.year + '.png';
  const preview = dlg.querySelector('img');
  preview.alt =
    'AI Token Annual Report ' +
    stats.year +
    '，全年 Token 总量 ' +
    amount(stats.total) +
    '，' +
    fields.map(([n, label]) => label + ' ' + n).join('，');
  preview.src = url;
  dlg.querySelector('a').href = url;
  dlg.querySelector('button').onclick = () => dlg.close();
  dlg.addEventListener('close', () => dlg.remove(), { once: true });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
