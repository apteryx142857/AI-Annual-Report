// Local vector fallback for browsers without WebGL.
function orbiter(c, x, y, size, roll, halo) {
  c.save();
  c.translate(x, y);
  c.rotate(roll);
  c.scale(size / 160, size / 160);
  function shape(d, fill) {
    c.fillStyle = fill;
    c.fill(new Path2D(d));
  }
  const steel = c.createLinearGradient(-18, 0, 18, 0);
  for (const [p, color] of [
    [0, '#ffbd82'],
    [0.2, '#fff9e8'],
    [0.55, '#dfdfdf'],
    [0.94, '#526179'],
    [1, '#afdaff'],
  ])
    steel.addColorStop(p, color);
  const flame = c.createLinearGradient(0, 59, 0, 197);
  flame.addColorStop(0, 'white');
  flame.addColorStop(0.22, '#fff7ad');
  flame.addColorStop(0.56, '#ff955892');
  flame.addColorStop(1, '#ffc06d00');
  halo(0, 90, 68, '#ffb563ba');
  shape('M-12 56 Q-14 97 0 203 Q14 97 12 56 Z', flame);
  shape('M-6 56 L0 118 L6 56 Z', flame);
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    shape('M9 -38 L46 37 L47 55 L9 45 Z', steel);
    shape('M9 -38 L46 37 L47 46 L38 28 L13 -10 Z', '#1a2033');
    shape('M24 1 L32 16 L32 44 L24 41 Z', '#cb4729');
    shape('M18 8 L24 20 L25 59 L15 58 Z', '#344055');
    c.restore();
  }
  shape('M-12 43 L-15 66 L15 66 L12 43 Z', '#1c2030');
  shape('M0 -92 Q-24 -55 -16 45 L-14 53 H14 L16 45 Q24 -55 0 -92 Z', steel);
  shape('M0 -92 Q-7 -82 -10 -67 H10 Q7 -82 0 -92 Z', '#ce4024');
  shape('M-11 -41 Q0 -53 11 -41 L9 -28 Q0 -34 -9 -28 Z', '#0b1929');
  shape('M-10 -40 Q0 -50 10 -40 L8 -37 Q0 -43 -8 -37 Z', '#6b9db2');
  c.fillStyle = '#c54b2a';
  c.fillRect(-17, 20, 34, 6);
  c.fillStyle = '#172437';
  c.fillRect(-16, 30, 32, 12);
  c.fillRect(-1, -47, 2, 15);
  c.fillStyle = '#fff6ce';
  c.fillRect(-14, 65, 28, 2);
  c.restore();
}

export function drawBackdrop(canvas, year, chapter = 0, paintYear = drawYear) {
  const c = canvas.getContext('2d');
  const w = canvas.width,
    h = canvas.height;
  const portrait = w / h < 1.08;
  const unit = Math.min(w, h);
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#020714');
  sky.addColorStop(0.64, '#193457');
  sky.addColorStop(1, '#060b1c');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  let seed = 1;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function halo(x, y, r, color) {
    const light = c.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, color);
    light.addColorStop(1, 'transparent');
    c.fillStyle = light;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  halo(0.77 * w, 0.52 * h, 0.64 * unit, '#4a75a98c');
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 180; i++) {
    const x = random();
    const band = 0.71 - 0.58 * x + (random() + random() - 1) * 0.19;
    halo(w * x, h * band, unit * (0.03 + 0.21 * random()), i % 4 ? '#5a88d50c' : '#83609410');
  }
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 1300; i++) {
    const x = random() * w,
      y = random() * h,
      r = ((random() ** 6 * 1.6 + 0.35) * unit) / 850;
    c.fillStyle = i % 4 ? '#dfedff99' : '#ffe6c79c';
    c.fillRect(x, y, r, r);
    if (i % 47 === 0) halo(x, y, r * 6, '#adcaff99');
  }
  const radius = Math.max(w, h) * 1.05;
  const horizon = h * (chapter === 0 ? 0.64 : chapter === 5 ? 0.96 : chapter === 8 ? 0.66 : 0.85);
  const cx = w * (chapter ? 0.7 : 0.45),
    cy = horizon + radius;
  halo(cx, horizon, 0.41 * unit, '#ffa964');
  const sea = c.createRadialGradient(cx, cy, 0, cx, cy, radius);
  for (const [f, color] of [
    [0, '#010613'],
    [0.94, '#071024'],
    [0.98, '#102d51'],
    [0.996, '#5b98c8'],
    [1, '#fff2db'],
  ])
    sea.addColorStop(f, color);
  c.fillStyle = sea;
  c.beginPath();
  c.arc(cx, cy, radius, 0, 2 * Math.PI);
  c.shadowColor = '#8cd8ff';
  c.shadowBlur = unit * 0.035;
  c.fill();
  c.shadowBlur = 0;
  c.save();
  c.translate(cx, horizon);
  c.scale(1, 0.1);
  halo(0, 0, 0.57 * unit, '#ffc490ae');
  c.restore();
  halo(cx, horizon, unit * 0.15, '#fff7c1');
  halo(cx, horizon, 0.045 * unit, 'white');
  const center = chapter === 0 || chapter === 8;
  const ox = center || portrait ? w * 0.5 : w * 0.71;
  const oy = h * (center ? 0.47 : portrait ? 0.724 : 0.52);
  const wide = center
    ? Math.min(w * 0.52, h * 0.62)
    : Math.min(w * (portrait ? 0.41 : 0.21), h * (portrait ? 0.16 : 0.34));
  if (chapter !== 5) {
    c.strokeStyle = '#fed7aaa6';
    c.lineWidth = Math.max(0.7, unit * 0.001);
    for (const n of [-1, 1]) {
      c.beginPath();
      c.ellipse(ox, oy, wide, wide * 0.215, n * 0.21, 0, 2 * Math.PI);
      c.stroke();
    }
  }
  if (chapter === 0) {
    paintYear(c, year, w, h, 0.52);
  }
  if (chapter !== 5) {
    const roll = [0.16, 0.6, -0.54, 0.94, 0.38, 0, -0.33, 0.71, 1.06][chapter];
    const scale = center ? Math.min(unit * 0.176, h * 0.145) : wide * 0.95;
    orbiter(c, ox, oy + (center ? h * 0.084 : 0), scale, roll, halo);
  }
}

export function drawYear(c, year, w, h, baseline) {
  const unit = Math.min(w, h);
  c.save();
  const font = Math.min(w * 0.38, h * 0.3),
    y = h * baseline;
  c.font = 'bold ' + font + 'px Baskerville,Georgia,serif';
  c.textAlign = 'center';
  const gold = c.createLinearGradient(0, y - font * 0.68, 0, y);
  for (const [f, color] of [
    [0, '#fff8db'],
    [0.4, '#ffdda9'],
    [0.65, '#ba7846'],
    [0.95, '#ffdfa2'],
    [1, '#ffeca4'],
  ])
    gold.addColorStop(f, color);
  for (let i = 9; i > 0; i--) {
    c.fillStyle = i === 9 ? '#ffca85' : '#633c26';
    c.fillText(year, w * 0.5, y + i * 0.001 * unit, w * 0.88);
  }
  c.fillStyle = gold;
  c.fillText(year, w * 0.5, y, w * 0.88);
  c.lineWidth = Math.max(1, unit * 0.0012);
  c.strokeStyle = '#ffebc7';
  c.strokeText(year, w * 0.5, y, w * 0.88);
  c.restore();
}
