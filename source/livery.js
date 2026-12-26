import * as T from 'three';

// Cylindrical print. The longitudinal seam is on the dark underside.
export function markings(rand, year) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1536;
  const c = canvas.getContext('2d');
  const ink = '#162135',
    white = '#f3f1e9',
    red = '#df351c',
    gap = '#85898d';
  const Y = (h) => 1536 - h * 409.6;
  function band(h, top, fill, x = 0, w = 1024) {
    c.fillStyle = fill;
    c.fillRect(x, Y(top), w, (top - h) * 409.6);
  }
  function label(s, h, x, size, fill = ink) {
    c.font = '900 ' + size + 'px Helvetica Neue, Arial, sans-serif';
    c.fillStyle = fill;
    c.textAlign = 'center';
    c.fillText(s, x, Y(h));
  }
  band(0, 3.75, white);
  band(0, 0.72, ink);
  band(0.737, 0.91, red);
  band(0.937, 0.955, red);
  band(3.125, 3.158, red);
  band(3.2, 3.56, red);
  band(3.525, 3.75, ink);
  for (const h of [1.018, 1.775, 2.05, 2.43, 2.6, 3.11, 3.325]) band(h, h + 0.003, gap);
  for (let i = 0; i < 32; i++) {
    const x = 16 + i * 32;
    band(0.49, 0.606, '#090e19', x - 11, 22);
    band(0.49, 0.606, gap, x - 10, 2);
    for (const h of [0.661, 0.989, 1.804, 2.016, 2.573]) band(h, h + 0.007, gap, x, 3);
    if (i % 3 === 0) band(1.82, 1.91, ink, x, 10);
  }
  for (const side of [-1, 1]) {
    c.save();
    c.translate(512, 0);
    c.scale(side, 1);
    band(0.2, 3.65, ink, 262, 250);
    band(0.92, 3.11, gap, 85, 1.5);
    band(0.92, 2.65, gap, 194, 2);
    band(1.026, 1.766, '#dcdcd7', 160, 33);
    band(1.12, 1.738, red, 205, 32);
    band(1.12, 1.738, red, 242, 6);
    for (let j = 0; j < 8; j++) band(2.125 + j * 0.03, 2.14 + j * 0.03, ink, 124, 51);
    for (const [x, h, w, d] of [
      [112, 1.3, 26, 67],
      [205, 2.17, 40, 100],
      [43, 2.23, 54, 49],
      [173, 2.84, 44, 72],
    ]) {
      c.beginPath();
      c.roundRect(x, Y(h) - d / 2, w, d, 6);
      c.lineWidth = 2;
      c.strokeStyle = gap;
      c.stroke();
      c.fillStyle = red;
      c.fillRect(x + 5, Y(h) - 3, w * 0.46, 6);
    }
    // Inset service doors and paired latches.
    for (let i = 0; i < 3; i++) {
      const h = 1.092 + i * 0.293;
      band(h, h + 0.024, ink, 64, 12);
      band(h + 0.003, h + 0.018, '#c6c8c9', 66, 9);
    }
    c.restore();
  }
  label(String(year).slice(-2), 1.35, 512, 97);
  label('O R B I T', 1.264, 512, 20);
  label('AI  /  ' + year, 0.797, 512, 23, white);
  // Mission insignia.
  c.fillStyle = red;
  c.beginPath();
  c.moveTo(512, Y(2.41));
  c.lineTo(546, Y(2.151));
  c.lineTo(512, Y(2.23));
  c.lineTo(478, Y(2.151));
  c.closePath();
  c.fill();
  for (let i = 0; i < 90; i++) {
    c.fillStyle = 'rgba(65,57,51,.16)';
    c.fillRect(rand() * 1024, rand() * 1536, 1, rand() * 14);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
