// Small reusable grain maps keep the work independent of the length of the letter.
let stock;
function makeStock() {
  let seed = 3721;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function map(size) {
    const surface = document.createElement('canvas');
    surface.width = surface.height = size;
    return surface.getContext('2d');
  }

  // Light catches the upper-left side of a tuft and leaves a shallow shadow opposite it.
  const n = 384;
  const base = map(n);
  const pixels = base.createImageData(n, n);
  const pulp = new Float32Array(n * n);
  for (let i = 0; i < pulp.length; i++) pulp[i] = random() + random() - 1;
  for (let i = 0; i < pulp.length; i++) {
    const above = pulp[(i + pulp.length - n - 1) % pulp.length];
    const roughness = 10 * pulp[i] - 6 * above;
    const tone = roughness - (random() > 0.994 ? 26 * random() : 0);
    pixels.data[4 * i] = 246 + tone;
    pixels.data[4 * i + 1] = 237 + tone;
    pixels.data[4 * i + 2] = 216 + tone * 1.2;
    pixels.data[4 * i + 3] = 255;
  }
  base.putImageData(pixels, 0, 0);

  // A low-density, randomly oriented web of short cotton fibres.
  const fibres = map(441);
  fibres.lineCap = 'round';
  for (let layer = 0; layer < 3; layer++) {
    const count = [1640, 690, 201][layer];
    fibres.beginPath();
    for (let i = 0; i < count; i++) {
      const x = random() * 441,
        y = random() * 441;
      const a = random() * Math.PI * 2,
        length = 1 + random() ** 2 * (6 + layer * 4);
      const dx = Math.cos(a) * length,
        dy = Math.sin(a) * length;
      const curl = random() * 0.6 - 0.3;
      fibres.moveTo(x, y);
      fibres.quadraticCurveTo(x + dx / 2 - dy * curl, y + dy / 2 + dx * curl, x + dx, y + dy);
    }
    fibres.lineWidth = [0.85, 1.1, 1.3][layer];
    fibres.strokeStyle = ['#69391719', '#89654822', '#84421925'][layer];
    fibres.stroke();
    fibres.translate(-0.6, -0.85);
    fibres.strokeStyle = '#fffefa72';
    fibres.stroke();
  }

  // Coarser areas of uneven pulp density. Interpolate the same field at unrelated scales.
  const haze = map(121);
  const mist = haze.createImageData(121, 121);
  for (let i = 0; i < mist.data.length; i += 4) {
    const v = random() + random() - 1;
    mist.data[i] = v > 0 ? 255 : 132;
    mist.data[i + 1] = v > 0 ? 255 : 91;
    mist.data[i + 2] = v > 0 ? 253 : 43;
    mist.data[i + 3] = Math.abs(v) * (v > 0 ? 185 : 23);
  }
  haze.putImageData(mist, 0, 0);
  return [base.canvas, fibres.canvas, haze.canvas];
}

export function paintStock(ctx, width, height) {
  if (!width || !height) return;
  const [grain, fibres, haze] = stock || (stock = makeStock());
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#f6edd8';
  ctx.globalAlpha = 1;
  ctx.fillRect(0, 0, Math.ceil(width), Math.ceil(height));
  ctx.imageSmoothingEnabled = true;
  function tile(source, scale, opacity) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.globalAlpha = opacity;
    ctx.fillStyle = ctx.createPattern(source, 'repeat');
    ctx.fillRect(0, 0, width / scale, height / scale);
    ctx.restore();
  }
  tile(grain, 0.78, 1);
  tile(haze, 2.85, 0.55);
  tile(haze, 21.4, 0.47);
  tile(fibres, 0.73, 0.92);

  ctx.globalAlpha = 1;
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(width, height));
  light.addColorStop(0, '#fffef039');
  light.addColorStop(0.5, '#ffefc404');
  light.addColorStop(1, '#a3693015');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  // Catchlight on the cut edge, darkening softly where the sheet turns away.
  for (const [x, y, dx, dy, lit] of [
    [0, 0, 22, 0, true],
    [0, 0, 0, 20, true],
    [width, 0, -29, 0, false],
    [0, height, 0, -28, false],
  ]) {
    const bevel = ctx.createLinearGradient(x, y, x + dx, y + dy);
    bevel.addColorStop(0, lit ? '#fffff6d4' : '#76492387');
    bevel.addColorStop(0.055, lit ? '#80572d31' : '#80572d3a');
    bevel.addColorStop(0.24, '#985e2311');
    bevel.addColorStop(1, '#ad733100');
    ctx.fillStyle = bevel;
    ctx.fillRect(Math.min(x, x + dx), Math.min(y, y + dy), Math.abs(dx) || width, Math.abs(dy) || height);
  }
  ctx.restore();
}
