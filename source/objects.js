import { towerLayout } from './towers';
import { brass } from './metal';
import * as T from 'three';

export const TAU = Math.PI * 2,
  V = T.Vector3;
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
function solid(c, extra = {}) {
  return new T.MeshStandardMaterial({ color: c, roughness: 0.55, ...extra });
}
function basic(c) {
  return new T.MeshBasicMaterial({ color: c, side: T.DoubleSide });
}
function add(g, geo, m, x = 0, y = 0, z = 0) {
  let a = new T.Mesh(geo, m);
  a.position.set(x, y, z);
  g.add(a);
  return a;
}
function box(g, x, y, z, w, h, d, m) {
  return add(g, new T.BoxGeometry(w, h, d), m, x, y, z);
}
function dots(g, geo, mat, entries) {
  const obj = new T.Object3D(),
    inst = new T.InstancedMesh(geo, mat, entries.length);
  entries.forEach(([x, y, z, w = 1, h = w, d = w, ry = 0, rz = 0, color], i) => {
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(0, ry, rz);
    obj.updateMatrix();
    inst.setMatrixAt(i, obj.matrix);
    if (color) inst.setColorAt(i, new T.Color(color));
  });
  g.add(inst);
  return inst;
}
const shine = document.createElement('canvas');
shine.width = shine.height = 128;
const ctx = shine.getContext('2d'),
  rad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
for (let [r, a] of [
  [0, 1],
  [0.08, 0.87],
  [0.21, 0.34],
  [0.49, 0.084],
  [1, 0],
])
  rad.addColorStop(r, 'rgba(255,255,255,' + a + ')');
ctx.fillStyle = rad;
ctx.fillRect(0, 0, 128, 128);
const map = new T.CanvasTexture(shine);
function glow(g, x, y, z, s, color, opacity = 0.8) {
  const a = new T.Sprite(
    new T.SpriteMaterial({
      map,
      opacity,
      color,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  a.scale.setScalar(s);
  a.position.set(x, y, z);
  g.add(a);
  return a;
}
// Hand-drawn high-contrast numerals. The double counters remain open in the solid.
const glyphs = {
  1: 'M 8 99 L 8 95 Q 30 94 30 85 L 30 21 Q 30 13 12 18 L 12 14 L 44 0 L 47 0 L 47 85 Q 47 94 67 95 L 67 99 Z',
  3: 'M 5 24 C 11 7 23 0 38 0 C 68 0 77 28 48 43 C 85 48 74 100 27 100 C 8 100 1 95 1 88 C 1 81 9 79 15 84 C 24 91 26 95 34 95 C 60 95 65 50 22 49 L 22 45 C 59 37 51 9 32 9 Q 17 9 9 26 Z',
  4: 'M 38 99 L 38 76 L 1 76 L 1 67 L 50 0 L 55 0 L 55 65 L 71 65 L 71 76 L 55 76 L 55 99 Z M 38 65 L 38 26 L 10 65 Z',
  5: 'M 20 1 L 65 1 L 59 15 L 22 15 L 16 29 C 90 27 83 100 23 100 C 9 100 1 95 1 89 C 1 81 10 81 16 86 C 25 94 28 95 34 94 C 61 91 64 45 5 44 Z',
  7: 'M 1 28 L 7 1 L 71 1 L 71 6 L 33 99 L 18 99 L 60 16 L 22 16 Q 8 16 5 29 Z',
  8: 'M 36 0 C 70 0 77 28 50 43 C 88 65 71 100 35 100 C 1 100 -11 69 21 52 C -10 30 4 0 36 0 Z M 36 5 C 12 5 16 25 45 40 C 60 27 56 5 36 5 Z M 25 55 C 8 73 16 95 36 95 C 59 95 66 76 25 55 Z',
  2: 'M 2 99 L 2 93 C 20 72 51 52 51 25 C 51 10 45 4 32 4 Q 18 4 13 15 C 27 12 29 33 15 33 C -4 33 1 0 34 0 C 55 0 68 10 68 27 C 68 49 37 65 14 85 L 49 85 C 59 85 64 82 67 70 L 71 70 L 66 99 Z',
  0: 'M 36 0 C 58 0 72 20 72 50 C 72 80 58 100 36 100 C 14 100 0 80 0 50 C 0 20 14 0 36 0 Z M 36 4 C 22 4 17 21 17 50 C 17 79 22 96 36 96 C 50 96 55 79 55 50 C 55 21 50 4 36 4 Z',
  6: 'M 65 2 L 65 6 C 39 8 20 25 17 52 C 24 42 32 38 43 38 C 62 38 72 51 72 68 C 72 87 58 100 37 100 C 16 100 0 85 0 58 C 0 23 27 1 65 2 Z M 37 44 C 25 44 17 55 17 65 C 17 83 23 96 37 96 C 50 96 55 82 55 68 C 55 53 49 44 37 44 Z',
};
// Only the four drawing commands used by these outlines.
function numeral(d) {
  const shape = new T.ShapePath();
  const ops = { M: 'moveTo', L: 'lineTo', C: 'bezierCurveTo', Q: 'quadraticCurveTo' };
  for (const [, op, args] of d.matchAll(/([MLCQ])([^A-Z]+)/g)) {
    shape[ops[op]](...args.trim().split(/ +/).map(Number));
  }
  return shape.toShapes(true);
}
export function year(g, number) {
  const { material, clock } = brass();
  const chars = [],
    shapes = new Map();
  for (const [i, k] of [...String(number).padStart(4, '0')].entries()) {
    if (!shapes.has(k)) {
      const geo = new T.ExtrudeGeometry(numeral(glyphs[k === '9' ? '6' : k]), {
        depth: 14,
        bevelEnabled: true,
        bevelSize: 1.04,
        bevelThickness: 1.2,
        bevelSegments: 4,
        curveSegments: 32,
      });
      geo.center();
      geo.rotateX(Math.PI);
      if (k === '9') geo.rotateZ(Math.PI);
      shapes.set(k, geo);
    }
    const a = add(g, shapes.get(k), material, [-7.12, -2.65, 2.65, 7.12][i], 2.48, 0);
    a.scale.setScalar(0.053);
    chars.push(a);
  }
  return (t) => {
    clock.value = t;
    chars.forEach((a, i) => {
      a.position.y = 2.48 + 0.055 * Math.sin(t * 0.74 + i * 0.48);
      a.rotation.y = 0.052 * Math.sin(t * 0.32 + i * 0.61);
      a.rotation.x = 0.04 * Math.cos(t * 0.44 + i * 0.4);
    });
  };
}
export function clock(g, hours) {
  const clock = group(g, 0, 4.17, 0);
  const brass = solid(0xffcf88, { metalness: 0.51, roughness: 0.26 });
  const copper = solid(0xd88c61, { metalness: 0.62, roughness: 0.35 });
  const midnight = solid(0x101f36, { metalness: 0.36, roughness: 0.24 });
  const ring = (r, w, z, mat) => add(clock, new T.TorusGeometry(r, w, 10, 144), mat, 0, 0, z);
  const disc = (r, h, z, mat) => {
    const a = add(clock, new T.CylinderGeometry(r, r, h, r > 1 ? 128 : 32), mat, 0, 0, z);
    a.rotation.x = Math.PI / 2;
    return a;
  };

  // Baked engraving lies beneath the raised hour bars and domed crystal.
  const dial = document.createElement('canvas');
  dial.width = dial.height = 1024;
  const c = dial.getContext('2d');
  c.translate(512, 512);
  c.scale(128, 128);
  const enamel = c.createRadialGradient(-1.2, -1.4, 0, 0, 0, 4);
  enamel.addColorStop(0, '#235384');
  enamel.addColorStop(0.42, '#102c54');
  enamel.addColorStop(0.79, '#081631');
  enamel.addColorStop(0.83, '#214363');
  enamel.addColorStop(1, '#06132a');
  c.fillStyle = enamel;
  c.fillRect(-4, -4, 8, 8);
  for (let i = 0; i < 720; i++) {
    c.rotate(TAU / 720);
    c.fillStyle = i % 3 ? '#cee8ff0b' : '#cee8ff1f';
    c.fillRect(-0.003, 0.22, 0.006, 2.96);
  }
  c.strokeStyle = '#95bbda66';
  c.lineWidth = 0.012;
  for (const r of [0.48, 1, 1.75, 2.5, 3.14, 3.7]) {
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.stroke();
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < 24; i++) {
    const a = (i * TAU) / 24;
    c.font = i % 6 ? '0.224px Georgia,serif' : 'bold 0.246px Georgia,serif';
    c.fillStyle = i % 6 ? '#fae8c9' : '#ffc474';
    c.fillText(String(i).padStart(2, '0'), 3.5 * Math.sin(a), -3.5 * Math.cos(a) + 0.01);
  }
  // Tiny stars are etched into the clear spaces between hour indices.
  for (let n = 1; n <= 145; n++) {
    const a = n * 2.4,
      r = 0.46 + 2.63 * ((n * 0.34919) % 1);
    c.beginPath();
    c.arc(Math.cos(a) * r, Math.sin(a) * r, n % 11 ? 0.015 : 0.027, 0, TAU);
    c.fillStyle = n % 7 ? '#9ad4ffcb' : '#efcd95';
    c.fill();
  }
  const dialMap = new T.CanvasTexture(dial);
  dialMap.colorSpace = T.SRGBColorSpace;
  dialMap.anisotropy = 4;
  disc(4.075, 0.36, -0.2, copper);
  ring(4.03, 0.093, -0.32, brass);
  ring(4.06, 0.083, 0.02, copper);
  ring(3.99, 0.039, 0.095, brass);
  ring(3.224, 0.026, 0.043, brass);
  ring(3.29, 0.017, 0.04, copper);
  add(
    clock,
    new T.CircleGeometry(4, 128),
    solid(0xffffff, { map: dialMap, roughness: 0.46, metalness: 0.1 }),
  );

  const max = Math.max(...hours),
    ticks = [],
    bars = [],
    knurl = [];
  // At 15° spacing even two adjacent maxima leave a 0.127-unit gap at the inner tips.
  const outerRadius = 3.15,
    innerRadius = 1.55,
    barWidth = 0.28;
  for (let i = 0; i < 120; i++) {
    const a = (i * TAU) / 120,
      x = Math.sin(a),
      y = Math.cos(a),
      major = i % 5 === 0;
    const len = major ? 0.26 : 0.106;
    ticks.push([(3.97 - len / 2) * x, (3.97 - len / 2) * y, 0.055, major ? 0.06 : 0.025, len, 0.073, 0, -a]);
    knurl.push([4.079 * x, 4.079 * y, -0.167, 0.069, 0.052, 0.196, 0, -a]);
    if (!major) continue;
    const h = hours[i / 5],
      bar = T.MathUtils.lerp(0.14, outerRadius - innerRadius, h / (max || 1)),
      center = outerRadius - bar / 2;
    bars.push([center * x, center * y, 0.082, barWidth, bar, 0.163, 0, -a, h === max ? 0xff632b : 0xffd18c]);
  }
  for (let i = 0; i < 32; i++) {
    const a = (i * TAU) / 32;
    ticks.push([
      0.294 * Math.sin(a),
      0.294 * Math.cos(a),
      0.11,
      0.028,
      i % 4 === 0 ? 0.156 : 0.092,
      0.054,
      0,
      -a,
    ]);
  }
  const unit = new T.BoxGeometry();
  dots(clock, unit, copper, knurl);
  dots(clock, unit, brass, ticks);
  // A shallow longitudinal bevel catches the key light differently at every hour.
  const crossSection = new T.Shape(
    [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.28],
      [0.32, 0.45],
      [0, 0.52],
      [-0.32, 0.45],
      [-0.5, 0.28],
    ].map(([x, z]) => new T.Vector2(x, z)),
  );
  const barGeo = new T.ExtrudeGeometry(crossSection, { depth: 1, bevelEnabled: false });
  barGeo.translate(0, 0, -0.5).rotateX(Math.PI / 2);
  dots(clock, barGeo, solid(0xffffff, { metalness: 0.32, roughness: 0.35 }), bars);

  // The pointer and counterweight rotate together around a fixed ruby pivot.
  const hand = group(clock, 0, 0, 0.24);
  box(hand, 0, 1.373, 0, 0.079, 3.805, 0.052, copper);
  box(hand, 0, 1.39, 0.03, 0.054, 3.76, 0.015, basic(0xff6330));
  const tip = new T.OctahedronGeometry(0.157);
  add(hand, tip, brass, 0, 3.86, 0.06).scale.set(1, 1.42, 0.46);
  add(hand, tip, basic(0xff5c24), 0, 3.867, 0.125).scale.set(0.57, 1.16, 0.23);
  glow(hand, 0, 3.98, 0.17, 1.14, 0xff7623, 0.81);
  // The open sight leaves the selected hour readable beneath the pointer.
  add(hand, new T.TorusGeometry(0.222, 0.022, 6, 32), brass, 0, 3.51, 0.063);
  add(hand, new T.TorusGeometry(0.116, 0.038, 8, 22), copper, 0, -0.578, 0.065);
  disc(0.255, 0.13, 0.306, midnight);
  ring(0.213, 0.041, 0.36, brass);
  disc(0.153, 0.08, 0.379, copper);
  add(clock, new T.SphereGeometry(0.092, 16, 12), solid(0xa0180e, { roughness: 0.11 }), 0, 0, 0.418);

  // A view-dependent softbox reflection on a thin convex sapphire crystal.
  const crystal = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        ray=reflect(normalize(p.xyz),normalize(normalMatrix*normal));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 ray;
      void main(){
        float s=dot(normalize(ray),normalize(vec3(-.65,.95,.4)));
        float gloss=.094*smoothstep(.58,.89,s)+.06*smoothstep(.83,.92,-s);
        gloss+=.024*(1.-smoothstep(.0,.025,abs(s-.55)));
        gl_FragColor=vec4(vec3(.48,.75,1.),gloss);
        #include <colorspace_fragment>
      }`,
  });
  const dome = add(clock, new T.SphereGeometry(3.98, 64, 16, 0, TAU, 0, Math.PI / 2), crystal, 0, 0, 0.23);
  dome.scale.y = 0.082;
  dome.rotation.x = Math.PI / 2;
  clock.rotation.y = -0.33;
  let prev = hours.indexOf(max);
  return (t, p, mon, memo, h, k, reduced) => {
    prev += (h - prev) * (reduced ? 1 : 0.15);
    hand.rotation.z = -(prev / 24 + 1) * TAU * (1 - (1 - p) ** 4);
    clock.rotation.y = -0.31 + 0.14 * Math.sin(t * 0.32);
  };
}
export function city(g, areas, rand) {
  // One tower per workspace, height encodes active days. Runways stay clear of the front row.
  const towers = [],
    trim = [],
    roofs = [],
    lights = [],
    beacons = [];
  const steel = solid(0xa4bdda, { metalness: 0.52, roughness: 0.49 });
  const unit = new T.BoxGeometry();
  const glass = solid(0xffffff, { metalness: 0.41, roughness: 0.19 });
  const palette = [0xffe6ad, 0xffb767, 0x85c9ff, 0x1d3960, 0xffdb9d];
  towerLayout(areas).forEach(({ x, z, w, h }, i) => {
    towers.push([x, h / 2, z, w, h, w, 0, 0, [0x416289, 0x265080, 0x203961, 0x48698a][i % 4]]);
    roofs.push([x, h, z, w + 0.03, 0.06, w + 0.03]);
    if (i % 3 || i < 5) trim.push([x, h + 0.07, z, w * 0.36, 0.11, w * 0.41]);
    if (i % 3 === 2) lights.push([x - w * 0.3, h + 0.052, z, w * 0.09, 0.048, w * 0.75, 0, 0, 0xff9652]);
    if (i < 5) {
      for (const side of [-1, 1])
        lights.push([x + side * w * 0.48, h / 2, z + w * 0.53, 0.022, h, 0.039, 0, 0, 0x94cdfa]);
    }
    if (i < 17) {
      for (const side of [-1, 1]) {
        trim.push([x + side * w * 0.46, h / 2, z + w * 0.5, 0.027, h, 0.036]);
      }
      for (let y = 0.19; y < h; y += 0.83) trim.push([x, y, z, w + 0.04, 0.042, w + 0.04]);
      lights.push([x, h - 0.08, z, w + 0.02, 0.052, w + 0.02, 0, 0, i < 5 ? 0xffd491 : 0x8dcdff]);
    }
    for (let j = 0.29; j < h - 0.19; j += 0.207) {
      const warm = rand() > 0.45;
      for (let b = -1; b <= 1; b++) {
        const c = rand() > 0.32 ? palette[warm ? (b === 0 ? 0 : 1) : 2] : palette[3];
        lights.push([x + b * w * 0.264, j, z + w * 0.5 + 0.007, w * 0.195, 0.088, 0.018, 0, 0, c]);
        if (i < 34)
          for (const side of [-1, 1]) {
            lights.push([
              x + side * w * 0.5,
              j,
              z + b * w * 0.26,
              0.016,
              0.084,
              w * 0.16,
              0,
              0,
              rand() > 0.62 ? palette[4] : 0x152949,
            ]);
          }
      }
    }
    if (i < 5) {
      trim.push([x, h + 0.33, z, 0.039, 0.63, 0.039]);
      beacons.push(glow(g, x, h + 0.66, z, 0.64, 0xff5938));
    }
  });
  const floor = group(g, 0, 0, -3.5);
  const dark = solid(0x172a43, { metalness: 0.28, roughness: 0.92 });
  for (const [y, r, b, h, m] of [
    [-0.08, 8.4, 8.35, 0.16, dark],
    [-0.27, 8.36, 8.18, 0.22, steel],
    [-0.51, 8.09, 8, 0.27, dark],
    [-0.74, 8.02, 7.54, 0.19, steel],
    [-1.01, 7.44, 5.25, 0.4, dark],
    [-1.32, 5, 2.5, 0.35, steel],
  ])
    add(floor, new T.CylinderGeometry(r, b, h, 96), m, 0, y, 0);
  for (const [y, r, width, color] of [
    [0.01, 8.26, 0.028, 0xffab58],
    [0.01, 7.84, 0.061, 0x466184],
    [0.025, 6.95, 0.06, 0x304862],
    [0.035, 7.17, 0.022, 0x9ccae2],
    [-0.58, 8.08, 0.03, 0x82b6ef],
    [-0.86, 7.53, 0.045, 0xffba76],
    [-1.22, 5.14, 0.025, 0x9acffa],
  ])
    add(floor, new T.TorusGeometry(r, width, 6, 128), basic(color), 0, y, 0).rotation.x = Math.PI / 2;
  // Radial deck seams, recessed docking lights and hull ribs share the same static batches.
  for (let i = 0; i < 96; i++) {
    const a = (TAU * i) / 96,
      x = Math.sin(a),
      z = Math.cos(a);
    lights.push([8.11 * x, -0.47, 8.11 * z - 3.5, 0.33, 0.07, 0.09, a, 0, i % 5 ? 0xd1edff : 0xff8739]);
    trim.push([8.11 * x, -0.48, 8.11 * z - 3.5, 0.1, 0.43, 0.23, a]);
    if (i % 2 === 0) {
      trim.push([6.3 * x, 0, 6.3 * z - 3.5, 0.039, 0.045, 3.85, a]);
      lights.push([8 * x, 0.063, 8 * z - 3.5, 0.12, 0.09, 0.1, a, 0, 0xffbb63]);
    }
  }
  for (const side of [-1, 1]) {
    for (let n = 0; n < 16; n++)
      lights.push([side * (0.48 + n * 0.32), 0.05, 1.68, 0.21, 0.049, 0.069, 0, 0, 0xffcb7a]);
    for (let j = 0; j < 3; j++) trim.push([side * (1.65 + j * 1.25), 0.096, 2.18, 1.02, 0.16, 0.46]);
  }
  dots(g, unit, dark, roofs);
  dots(g, unit, glass, towers);
  dots(g, unit, steel, trim);
  dots(g, unit, basic(0xffffff), lights);
  const highlight = add(
    g,
    unit,
    new T.MeshBasicMaterial({
      color: 0xff9f44,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  const marker = group(g);
  glow(marker, 0, 0, 0, 1.56, 0xff6200);
  add(marker, new T.OctahedronGeometry(0.21), basic(0xff9c64));
  const shuttle = group(floor);
  add(shuttle, new T.SphereGeometry(0.14, 12, 8), steel).scale.set(2.2, 0.63, 1);
  box(shuttle, -0.06, 0, 0, 0.19, 0.029, 0.51, steel);
  glow(shuttle, -0.31, 0, 0, 1.03, 0x72d7ff);
  glow(shuttle, 0.25, 0.01, 0, 0.27, 0xff9369);
  g.rotation.y = -0.21;
  return (t, p, m, v, h, k) => {
    g.scale.y = 0.04 + 0.96 * (1 - (1 - p) ** 4);
    const [x, y, z, width, height] = towers[k];
    highlight.position.set(x, y, z);
    highlight.scale.set(width + 0.061, height + 0.13, width + 0.061);
    marker.position.set(x, height + 1.08 + 0.12 * Math.cos(3 * t), z);
    marker.rotation.y = t * 2;
    beacons.forEach((b, i) => {
      b.material.opacity = 0.54 + 0.44 * Math.cos(i + 3 * t);
    });
    const phase = t * 0.34 - 0.38;
    shuttle.position.set(7.94 * Math.sin(phase), 0.57 + 0.09 * Math.sin(3 * t), 7.94 * Math.cos(phase));
    shuttle.rotation.y = phase;
  };
}
export function tide(g, months) {
  const max = Math.max(...months),
    bulbs = [],
    bases = [];
  const points = months.map(
    (n, i) => new V(i * 1.01 - 5.55, 0.37 + (6.1 * n) / max, 1.35 * Math.sin(i * 0.62)),
  );
  const curve = new T.CatmullRomCurve3(points, false, 'centripetal');
  const brass = solid(0xf7a857, { metalness: 0.49, roughness: 0.24 });
  const porcelain = solid(0x75899b, { metalness: 0.34, roughness: 0.31 });
  const tubes = new T.InstancedMesh(new T.CylinderGeometry(0.014, 0.027, 1, 10), brass, 12);
  const tracer = new T.Mesh(new T.TubeGeometry(curve, 264, 0.031, 7, false), basic(0xffdc96));
  const glowTip = glow(g, 0, 0, 0, 1.9, 0xff9e54);
  const indicator = group(g);
  add(indicator, new T.TorusGeometry(0.308, 0.023, 7, 52), basic(0xffa451));
  glow(indicator, 0, 0, 0, 2.17, 0xff9a37);
  g.add(tubes, tracer);
  const frame = new T.Object3D();
  for (const [i, { x, y, z }] of points.entries()) {
    frame.scale.y = y;
    frame.position.set(x, y / 2, z);
    frame.updateMatrix();
    tubes.setMatrixAt(i, frame.matrix);
    const base = group(g, x, 0, z);
    add(base, new T.CylinderGeometry(0.196, 0.28, 0.1, 20), porcelain);
    add(base, new T.TorusGeometry(0.223, 0.026, 6, 30), brass).rotation.x = Math.PI / 2;
    glow(base, 0, 0.14, 0, 0.68, 0x84c9ff);
    bases.push(base.position.clone());
    add(g, new T.SphereGeometry(0.113, 14, 10), basic(0xffedbf), x, y, z);
    bulbs.push(glow(g, x, y, z, 1.28, 0xff9429));
  }
  const baseCurve = new T.CatmullRomCurve3(bases);
  add(g, new T.TubeGeometry(baseCurve, 88, 0.028, 6), porcelain);
  let selected = months.indexOf(max);
  return (t, p, i, memo, hour, port, reduced, dt) => {
    const distance = i - selected;
    selected += distance * (reduced ? 1 : 1 - Math.exp(-7.6 * dt));
    curve.getPoint(selected / 11, indicator.position);
    indicator.rotation.y = 0.3 * Math.cos(t * 1.32);
    const segment = Math.min(1, p * 1.15);
    tracer.geometry.setDrawRange(0, Math.floor(264 * segment) * 42);
    curve.getPoint(segment, glowTip.position);
    glowTip.visible = p < 0.87;
    bulbs.forEach((b, j) => b.scale.setScalar((j === i ? 2.12 : 1.04) + 0.08 * Math.cos(j + t * 1.78)));
    g.rotation.y = 0.114 * Math.sin(0.36 * t);
  };
}
export function letters(g, rand) {
  const phase = rand() * 6;
  const a = new T.Group();
  // Bake the folded paper shadows and grain once.
  function paper(front) {
    const canvas = document.createElement('canvas');
    canvas.width = 624;
    canvas.height = 384;
    const c = canvas.getContext('2d');
    function gradient(x, y, ...colors) {
      const m = c.createLinearGradient(0, 0, x, y);
      colors.forEach((v, i) => m.addColorStop(i / (colors.length - 1), v));
      return m;
    }
    c.fillStyle = front
      ? gradient(624, 384, '#edcda2', '#d5ad7f', '#fff1d1')
      : gradient(624, 384, '#fff3d7', '#eed2ad');
    c.fillRect(0, 0, 624, 384);
    if (front) {
      function fold(path, fill, dy, blur) {
        c.save();
        c.shadowColor = 'rgba(64,23,9,.66)';
        c.shadowBlur = blur;
        c.shadowOffsetY = dy;
        c.fillStyle = fill;
        c.fill(path);
        c.restore();
        c.strokeStyle = '#fff7df';
        c.lineWidth = 2.5;
        c.stroke(path);
      }
      fold(new Path2D('M0 384L312 102L624 384Z'), gradient(0, 384, '#ac714c', '#f3d4a8', '#ffeac3'), -3, 9);
      fold(
        new Path2D('M0 0H624L327 233Q312 245 297 233Z'),
        gradient(0, 230, '#faeaca', '#fff5dd', '#eec996'),
        9,
        17,
      );
      c.strokeStyle = '#b58955';
      c.lineWidth = 2;
      c.stroke(new Path2D('M6 0L302 221Q312 229 322 221L618 0'));
      const shadow = c.createRadialGradient(317, 231, 21, 317, 231, 74);
      shadow.addColorStop(0, '#6f3515be');
      shadow.addColorStop(1, '#6f351500');
      c.fillStyle = shadow;
      c.fillRect(240, 154, 154, 154);
    } else {
      c.strokeStyle = '#b58959';
      c.lineWidth = 2;
      c.strokeRect(14, 14, 596, 356);
      c.beginPath();
      c.arc(312, 191, 52, 0, TAU);
      c.stroke();
      c.beginPath();
      c.ellipse(312, 191, 91, 14, -0.35, 0, TAU);
      c.stroke();
    }
    const pixels = c.getImageData(0, 0, 624, 384);
    let seed = 42;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const n = (seed / 4294967296 - 0.5) * 30;
      for (let j = 0; j < 3; j++) pixels.data[i + j] += n;
    }
    c.putImageData(pixels, 0, 0);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return solid(0xf4eadf, { map, roughness: 0.91 });
  }
  box(a, 0, 0, 0, 2.615, 1.606, 0.049, solid(0xb99070));
  for (const front of [true, false]) {
    const geo = new T.PlaneGeometry(2.62, 1.61, 10, 4);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.012 * (1 - (pos.getX(i) / 1.31) ** 2));
    geo.computeVertexNormals();
    const face = add(a, geo, paper(front), 0, 0, front ? 0.025 : -0.025);
    if (!front) face.rotation.y = Math.PI;
  }
  // The recessed seal has an irregular raised lip and a gold compass.
  const profile = [
    [0, 0.03],
    [0.188, 0.03],
    [0.211, 0.043],
    [0.218, 0.071],
    [0.205, 0.102],
    [0.188, 0.117],
    [0.168, 0.115],
    [0.151, 0.091],
    [0.13, 0.086],
    [0, 0.086],
  ];
  const seal = new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    36,
  ).rotateX(Math.PI / 2);
  const pos = seal.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      theta = Math.atan2(y, x);
    if (Math.hypot(x, y) < 0.16) continue;
    const wobble =
      0.043 * Math.sin(theta * 5) + 0.03 * Math.sin(theta * 7 + 0.86) + 0.029 * Math.cos(theta * 3);
    pos.setXYZ(i, x * (1 + wobble), y * (1 + wobble), pos.getZ(i) + wobble * 0.08);
  }
  seal.computeVertexNormals();
  add(a, seal, solid(0xbe2618, { roughness: 0.31 }), 0, -0.13, 0);
  const gold = solid(0xffbc54, { roughness: 0.24, metalness: 0.42, emissive: 0x714115 });
  add(a, new T.TorusGeometry(0.134, 0.006, 5, 36), gold, 0, -0.13, 0.093);
  const star = new T.Shape();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 0.034 : i % 4 ? 0.076 : 0.119;
    const x = r * Math.sin((TAU * i) / 16),
      y = r * Math.cos((TAU * i) / 16);
    if (i) star.lineTo(x, y);
    else star.moveTo(x, y);
  }
  star.closePath();
  add(
    a,
    new T.ExtrudeGeometry(star, { depth: 0.009, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 1 }),
    gold,
    0,
    -0.13,
    0.089,
  );
  g.add(a);
  a.scale.setScalar(2.45);
  return (t) => {
    a.position.set(0, 3.4 + .18 * Math.sin(phase + t * .65), 1);
    a.rotation.set(.08 * Math.sin(t * .5), -.21 + .09 * Math.sin(t * .31), -.12 + .06 * Math.cos(t * .65));
  };
}
export function orbit(g, r, tilt = 0, slope = 0, color = 0xf5cc95) {
  const ring = group(g);
  const geo = new T.BufferGeometry().setFromPoints(
    Array.from(
      { length: 321 },
      (_, i) => new V(Math.cos((TAU * i) / 320) * r, 0, Math.sin((TAU * i) / 320) * r),
    ),
  );
  const line = new T.Line(
    geo,
    new T.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.43,
      depthWrite: false,
    }),
  );
  ring.add(line);
  ring.rotation.order = 'ZXY';
  ring.rotation.set(tilt, 0, slope);
  const dot = group(ring);
  add(dot, new T.SphereGeometry(0.074, 16, 12), basic(color), r, 0, 0);
  glow(dot, r, 0, 0, 0.9, color);
  return dot;
}
export function galaxy(g, daily, rand) {
  // Bright stars correspond to days. Faint dust fills the space between
  // them and has a finite vertical thickness when viewed edge on.
  const stars = [],
    halos = [],
    dust = [],
    hue = [],
    mx = Math.max(...daily.map((d) => d[1]));
  for (const [i, [, n, tool]] of daily.entries()) {
    const r = 1 + Math.sqrt((i + 0.13) / daily.length) * 4.96;
    const a = r * 0.988 + (i * TAU) / 3 + 0.48 * rand();
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r,
      y = (rand() - 0.5) * 0.55;
    const size = 0.024 + 0.104 * Math.sqrt(n / mx);
    const color =
      [0, 0x75c2ff, 0xff865a, 0xffefb0, 0xb592ff, 0x52dfac][tool] || (i % 5 === 0 ? 0xffae73 : i % 4 === 1 ? 0xadddff : 0xffe7b3);
    stars.push([x, y, z, size, size, size, 0, 0, color]);
    halos.push([x, y, z, size * 9, size * 9, size * 9, 0, 0, color]);
    if (n === mx) glow(g, x, y, z, 2.3, 0xff9a35);
  }
  const incandescent = basic(0xffffff);
  incandescent.color.multiplyScalar(2.4);
  dots(g, new T.SphereGeometry(1, 10, 7), incandescent, stars);
  dots(
    g,
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
      side: T.DoubleSide,
    }),
    halos,
  );
  for (let j = 0; j < 16500; j++) {
    const r = rand() ** 0.73 * 6.4;
    const scatter = rand() + rand() + rand() - 1.5;
    const angle =
      r * 0.988 + ((j % 3) * TAU) / 3 + 0.23 + scatter * (0.36 + 1.5 / (1 + r)) + (j % 6 === 0 ? 0.51 : 0);
    const weight = 0.04 + rand() ** 3 * 0.82;
    dust.push(Math.sin(angle) * r, (rand() + rand() - 1) * (0.25 + 0.58 / (1 + r)), Math.cos(angle) * r);
    const c = new T.Color(r < 1.8 ? 0xffbf84 : j % 7 === 0 ? 0xff885f : 0x81baff);
    c.multiplyScalar(weight * (0.3 + 0.98 * (1 - r / 6.4)));
    hue.push(c.r, c.g, c.b);
  }
  const gas = new T.BufferGeometry();
  gas.setAttribute('position', new T.Float32BufferAttribute(dust, 3));
  gas.setAttribute('color', new T.Float32BufferAttribute(hue, 3));
  for (const [size, opacity] of [
    [0.095, 0.53],
    [0.59, 0.052],
  ]) {
    g.add(
      new T.Points(
        gas,
        new T.PointsMaterial({
          map,
          size,
          opacity,
          transparent: true,
          vertexColors: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      ),
    );
  }
  glow(g, 0, 0, 0, 4.4, 0xffac6c);
  glow(g, 0, 0, 0, 1.62, 0xfff4d6);
  const systems = [orbit(g, 6.45, 0.08, 0.01, 0xa0bce4), orbit(g, 6.67, 0.16, 0.04, 0xffdd9f)];
  return (t, p) => {
    g.rotation.set(0.59 + Math.sin(t * 0.15) * 0.15, t * 0.074 + 1.2 * (1 - p) ** 2, 0.24, 'ZXY');
    systems.forEach((a, i) => (a.rotation.y = t * (0.34 - i * 0.08) + i * 1.78));
  };
}
// Foil ridges are geometry, so specular highlights follow the craft as it turns.
function thermalBlanket() {
  const geo = new T.BoxGeometry(1.28, 1.37, 1.38, 21, 22, 22);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const ridge = Math.sin(x * 48 + y * 31 + z * 29) * Math.cos(y * 23 - x * 21 + z * 35);
    const scale = 1 + 0.046 * ridge;
    p.setXYZ(i, x * scale, y * scale, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}
function satellite(g) {
  const metal = solid(0xdde7ed, { roughness: 0.29, metalness: 0.45 }),
    ink = solid(0x182432, { metalness: 0.55, roughness: 0.42 }),
    foil = solid(0xffac36, { metalness: 0.48, roughness: 0.33, flatShading: true }),
    blue = solid(0xffffff, { metalness: 0.29, roughness: 0.21 });
  const spars = [],
    cells = [],
    lines = [],
    unit = new T.BoxGeometry();
  add(g, thermalBlanket(), foil);
  box(g, 0, -0.14, 0, 2.19, 0.093, 0.12, metal);
  for (const side of [-1, 1]) {
    spars.push([0, side * 0.717, 0, 1.39, 0.093, 1.47], [side * 0.624, 0, 0.703, 0.078, 1.39, 0.074]);
    // Finned radiator, solar array hinges and bus bars.
    box(g, side * 0.689, 0.205, 0.01, 0.082, 0.79, 1.07, ink);
    for (let j = 0; j < 9; j++) spars.push([side * 0.743, 0.55 - j * 0.084, 0.005, 0.07, 0.029, 1.05]);
    const hinge = add(g, new T.CylinderGeometry(0.131, 0.131, 0.22, 16), metal, side * 0.89, -0.14, 0);
    hinge.rotation.z = Math.PI / 2;
    const x = side * 2.16;
    box(g, x, -0.14, 0, 2.26, 1.4, 0.071, ink);
    for (const sign of [-1, 1]) {
      spars.push(
        [x, -0.14 + sign * 0.714, 0, 2.32, 0.042, 0.088],
        [x + sign * 1.134, -0.14, 0, 0.042, 1.4, 0.088],
      );
    }
    for (let j = 0; j < 8; j++) {
      for (let k = 0; k < 5; k++) {
        const cx = x + (j - 3.5) * 0.277,
          cy = -0.14 + (k - 2) * 0.276;
        const shade = Math.cos(j * 0.71 + k * 0.53 + side * 2) * 0.5 + 0.5;
        const color = new T.Color(0x17317d).lerp(new T.Color(0x4b8dee), shade);
        cells.push([cx, cy, 0.042, 0.258, 0.257, 0.022, 0, 0, color]);
        lines.push([cx, cy, 0.055, 0.234, 0.009, 0.004]);
      }
      lines.push([x + (j - 3) * 0.277, -0.14, 0.054, j === 3 ? 0.026 : 0.018, 1.37, 0.007]);
    }
    for (let j = 0; j < 4; j++) lines.push([x, -0.14 + (j - 1.5) * 0.276, 0.054, 2.21, 0.018, 0.006]);
    glow(g, side * 3.31, 0.58, 0, 0.48, 0xff7431);
  }
  dots(g, unit, metal, spars);
  dots(g, unit, blue, cells);
  dots(g, unit, basic(0x9cb5d6), lines);
  const dish = group(g, 0, 0.836, 0.02);
  dish.rotation.set(0.33, 0, -0.6);
  const profile = Array.from(
    { length: 12 },
    (_, j) => new T.Vector2(0.062 * j, 0.042 + 0.31 * (j / 11) ** 2),
  );
  add(
    dish,
    new T.LatheGeometry(profile, 36),
    solid(0xe3e9f3, { side: T.DoubleSide, metalness: 0.24, roughness: 0.38 }),
  );
  add(dish, new T.TorusGeometry(0.68, 0.023, 6, 48), metal, 0, 0.352, 0).rotation.x = Math.PI / 2;
  add(dish, new T.CylinderGeometry(0.125, 0.18, 0.29, 16), ink, 0, 0, 0);
  for (let j = 0; j < 3; j++) {
    const phase = (j * TAU) / 3;
    const strut = group(dish);
    strut.rotation.y = phase;
    box(strut, 0.304, 0.546, 0, 0.021, 0.729, 0.021, ink).rotation.z = 0.905;
  }
  add(dish, new T.CylinderGeometry(0.078, 0.129, 0.157, 12), foil, 0, 0.8, 0);
  glow(dish, 0, 0.932, 0, 0.66, 0xffcb79);
  // The nested rims stand clear of the blanket and shade the optical glass.
  for (const [r, z, depth, mat] of [
    [0.422, 0.757, 0.116, ink],
    [0.373, 0.84, 0.068, metal],
    [0.315, 0.925, 0.144, ink],
    [0.287, 1.01, 0.032, metal],
    [0.246, 1.035, 0.035, ink],
  ]) {
    add(g, new T.CylinderGeometry(r, r, depth, 24), mat, 0, 0.05, z).rotation.x = Math.PI / 2;
  }
  const lens = add(
    g,
    new T.SphereGeometry(0.186, 18, 12),
    solid(0x163973, { roughness: 0.08, metalness: 0.46 }),
    0,
    0.05,
    1.044,
  );
  lens.scale.z = 0.56;
  glow(g, -0.044, 0.1, 1.15, 0.36, 0x80cdff);
}
export function satellites(g, signal, reduced, count) {
  const a = group(g, -2.61, -1.65, 0);
  satellite(a);
  if (count !== 2) {
    const fleet = Array.from({ length: Math.min(8, count) }, (_, i) => {
      if (!i) return a;
      const craft = a.clone();
      g.add(craft);
      return craft;
    });
    const path = orbit(g, 5.3, 0.52, 0.64, 0xb1d2ff);
    return (t) => {
      const index = signal();
      const size = Math.min(1.42, 2.6 / fleet.length);
      fleet.forEach((craft, i) => {
        const angle = (i * TAU) / fleet.length + t * 0.075;
        const active = index >= 0 && index < count && index % fleet.length === i;
        const zoom = size * (active ? 1.18 : 1);
        craft.scale.setScalar(T.MathUtils.lerp(craft.scale.x, zoom, reduced ? 1 : 0.16));
        craft.rotation.set(0.22, 0.36 + 0.2 * Math.sin(t * 0.45 + i), -0.27);
        if (count === 1) craft.position.set(0, Math.cos(t * 0.73) * 0.35, 0);
        else craft.position.set(4.2 * Math.sin(angle), 3.58 * Math.cos(angle), Math.cos(angle));
      });
      path.rotation.y = t * 0.38;
    };
  }
  // Both spacecraft reuse the same geometries and materials.
  const b = a.clone();
  g.add(b);
  b.position.set(2.9, 2.21, -1);
  b.scale.setScalar(0.73);
  const d = orbit(g, 5.14, 0.42, 0.56),
    d2 = orbit(g, 5.23, 0.44, 0.67, 0xaacbff);
  const pulse = glow(g, 0, 0, 0, 1.32, 0xffc958);
  return (t) => {
    const active = signal(),
      ease = reduced ? 1 : 0.13;
    const zoom = (obj, target) => obj.scale.setScalar(T.MathUtils.lerp(obj.scale.x, target, ease));
    zoom(a, active === 0 ? 1.13 : active === 1 ? 0.64 : 1);
    zoom(b, active === 1 ? 1.08 : active === 0 ? 0.51 : 0.73);
    pulse.visible = active !== 0 && active !== 1;
    a.rotation.set(0.22, 0.27 + Math.sin(t * 0.38) * 0.22, -0.21);
    b.rotation.set(0.34, -0.45 + Math.sin(t * 0.51) * 0.1, 0.41);
    a.position.y = -1.65 + Math.cos(t * 0.73) * 0.38;
    b.position.y = 2.21 + Math.sin(t * 0.73) * 0.38;
    d.rotation.y = t * 0.42;
    d2.rotation.y = t * 0.42 + 2.5;
    pulse.position.lerpVectors(a.position, b.position, (t * 0.52) % 1);
    pulse.position.z += 0.65;
  };
}
