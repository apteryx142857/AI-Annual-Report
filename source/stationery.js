import { paintStock } from './stock';

// All dimensions are in CSS pixels, shared by the moving paper and reading surface.
function layer(w, h) {
  const view = document.createElement('canvas');
  const ratio = Math.min(2, Math.max(1.5, devicePixelRatio), 1824 / Math.max(w, h));
  view.width = Math.round(w * ratio);
  view.height = Math.round(h * ratio);
  const ctx = view.getContext('2d');
  ctx.scale(view.width / w, view.height / h);
  return ctx;
}

function circle(c, x, y, r, fill = false) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  fill ? c.fill() : c.stroke();
}

// An original miniature night landscape with a perforated gum edge and a cancellation mark.
function stamp(c, x, y, k, year) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.rotate(0.072);
  c.save();
  c.shadowColor = '#54280566';
  c.shadowOffsetX = 1;
  c.shadowOffsetY = 1.8;
  c.shadowBlur = 2.4;
  c.fillStyle = '#fff5db';
  c.beginPath();
  c.moveTo(-34, -40);
  for (let i = 0; i < 12; i++) c.arc(-31.17 + (i * 68) / 12, -40, 1.35, Math.PI, 0, true);
  for (let i = 0; i < 14; i++) c.arc(34, -37.14 + (i * 80) / 14, 1.35, -Math.PI / 2, -Math.PI * 1.5, true);
  for (let i = 0; i < 12; i++) c.arc(31.17 - (i * 68) / 12, 40, 1.35, 0, -Math.PI, true);
  for (let i = 0; i < 14; i++) c.arc(-34, 37.14 - (i * 80) / 14, 1.35, Math.PI / 2, -Math.PI / 2, true);
  c.closePath();
  c.fill();
  c.restore();
  const sky = c.createLinearGradient(0, -35, 0, 29);
  sky.addColorStop(0, '#1c3551');
  sky.addColorStop(0.66, '#578090');
  sky.addColorStop(0.9, '#eeb782');
  c.fillStyle = sky;
  c.fillRect(-29, -35, 58, 70);
  c.strokeStyle = '#f7e8be';
  c.lineWidth = 0.65;
  c.strokeRect(-26.6, -32.6, 53.2, 65.2);
  c.fillStyle = '#ffdfa3';
  circle(c, 7, -9, 12.6, true);
  c.save();
  c.beginPath();
  c.rect(-26, -32, 52, 64);
  c.clip();
  for (let i = 0; i < 54; i++) {
    const x = (Math.sin(i * 794 + 0.8) * 0.5 + 0.5) * 52 - 26,
      y = (Math.sin(135 * i) * 0.5 + 0.5) * 34 - 32;
    circle(c, x, y, i % 9 === 0 ? 0.87 : 0.42, true);
  }
  c.fillStyle = '#fdf3dc';
  c.font = '17px Georgia';
  c.fillText('✧', -20, -11);
  for (let n = 0; n < 3; n++) {
    c.fillStyle = ['#64878a', '#39546a', '#233b50'][n];
    c.beginPath();
    c.moveTo(-27, 39);
    for (let i = -27; i <= 27; i++)
      c.lineTo(i, 1 + n * 7 + Math.sin(i * 0.13 + n * 3) * 5 + Math.cos(i * 0.42) * 1.8 + Math.sin(5 * i));
    c.lineTo(27, 39);
    c.fill();
  }
  c.restore();
  c.fillStyle = '#ffe8ba';
  c.font = 'bold 9px Georgia';
  c.textAlign = 'center';
  c.fillText('AIR  MAIL', 0, 28);
  c.rotate(-0.31);
  c.translate(-53, -9);
  c.strokeStyle = c.fillStyle = '#89362ec4';
  c.lineWidth = 1.4;
  circle(c, 0, 0, 32);
  c.lineWidth = 0.7;
  circle(c, 0, 0, 29);
  circle(c, 0, 0, 21);
  c.lineWidth = 1.05;
  for (const top of [-7, 7]) {
    c.beginPath();
    c.moveTo(-20, top);
    c.lineTo(20, top);
    c.stroke();
  }
  c.font = 'bold 12px Georgia';
  c.fillText(String(year), 0, 4);
  c.font = '10px Georgia';
  c.fillText('✧', 0, -10);
  c.fillText('✦', 0, 18);
  for (const [i, ch] of Array.from('ORBITAL POST').entries()) {
    c.save();
    c.rotate((i - 5.5) * 0.19);
    c.font = 'bold 6px Georgia';
    c.fillText(ch, 0, -23);
    c.restore();
  }
  for (let n = 0; n < 4; n++) {
    const y = 13 + n * 4;
    c.beginPath();
    c.moveTo(-89, y);
    for (let i = -89; i <= -19; i++) c.lineTo(i, y + Math.sin(i * 0.15) * 2.7);
    c.stroke();
  }
  c.restore();
}

function crease(c, w, y, sign) {
  c.save();
  c.translate(0, y);
  c.scale(1, sign);
  const light = c.createLinearGradient(0, -42, 0, 39);
  for (const [position, shade] of [
    [0, '#68300000'],
    [0.29, '#65390709'],
    [0.486, '#8f56211c'],
    [0.51, '#74431533'],
    [0.527, '#fffbdf86'],
    [0.65, '#fffada3c'],
    [1, '#ffffff00'],
  ])
    light.addColorStop(position, shade);
  c.fillStyle = light;
  c.fillRect(0, -42, w, 81);
  for (let j = 0; j < 3; j++) {
    c.beginPath();
    for (let x = 0; x <= w + 3; x += 3) c.lineTo(x, j + 0.32 * Math.sin(x / 24) + 0.12 * Math.cos(x * 7));
    c.lineWidth = j === 0 ? 0.62 : 1;
    c.strokeStyle = ['#68431b3a', '#fffee6c9', '#8552211b'][j];
    c.stroke();
  }
  c.restore();
}

export function stationery(sheet, year, simulated, foldHeight) {
  const w = sheet.clientWidth,
    h = sheet.clientHeight;
  const style = getComputedStyle(sheet);
  const lead = parseFloat(style.getPropertyValue('--rule')),
    gutter = parseFloat(style.getPropertyValue('--gutter'));
  const header = parseFloat(style.getPropertyValue('--head'));
  const base = layer(w, h);
  paintStock(base, w, h);
  const back = layer(w, h);
  back.drawImage(base.canvas, 0, 0, w, h);
  back.fillStyle = '#c2934912';
  back.fillRect(0, 0, w, h);
  base.fillStyle = '#a849343c';
  base.fillRect(gutter - 14, 0, 0.8, h);
  base.fillRect(gutter - 17, 0, 0.56, h);
  const head = layer(w, header);
  head.fillStyle = '#71503b';
  head.textAlign = 'left';
  head.font = `${w < 480 ? 12 : 14}px "Songti SC","STSong",serif`;
  head.fillText('岁 末 来 信', gutter, header * 0.48);
  head.fillStyle = '#9a6752';
  head.font = 'italic ' + (w < 480 ? 12 : 14) + 'px Georgia';
  head.fillText(year + (simulated ? '  /  模拟数据' : ''), gutter, header * 0.48 + 21);
  const k = Math.min((w - gutter - 142) / 168, (header - 12) / 95, 1);
  stamp(head, w - gutter * 0.7 - 28 * k, header * 0.5, k, year);
  head.fillStyle = '#8d5e474c';
  head.fillRect(gutter, header - 5, w - 2 * gutter, 0.8);
  const face = layer(w, h);
  face.drawImage(base.canvas, 0, 0, w, h);
  // The two creases belong to the scrolling paper. Reuse the same narrow
  // strips on the animated sheet, without a canvas as tall as the letter.
  const band = 88;
  const creases = [1, -1].map((sign, i) => {
    const strip = layer(w, band);
    const top = (foldHeight * (i + 1)) / 3 - band / 2;
    crease(strip, w, band / 2, sign);
    strip.canvas.style.top = top + 'px';
    strip.canvas.style.height = band + 'px';
    face.drawImage(strip.canvas, 0, top, w, band);
    return strip.canvas;
  });
  sheet.querySelector('.paper-creases').replaceChildren(...creases);
  face.drawImage(head.canvas, 0, 0, w, header);
  face.fillStyle = '#54657731';
  for (let y = header + lead - 1; y < h; y += lead) face.fillRect(gutter, y, w - gutter * 2, 0.72);
  for (const canvas of [head.canvas, base.canvas]) canvas.setAttribute('aria-hidden', 'true');
  sheet.querySelector('.paper-fibre').replaceChildren(base.canvas);
  sheet.querySelector('.letterhead').replaceChildren(head.canvas);
  return { w, h, front: face.canvas, back: back.canvas };
}
