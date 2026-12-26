import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { engine } from './engine';
import { markings } from './livery';
import hullFragment from './hull.glsl';

const ceramic = 0xeeeae2,
  insulation = 0x1a202b,
  scarlet = 0xd6361d,
  copper = 0xd09858,
  steel = 0x9aabb5;
const PAINT = 0,
  METAL = 1,
  GLASS = 2,
  TILE = 4,
  BARREL = 5,
  WING = 6;
const sections = [
  [0.38, 0.38],
  [0.398, 0.54],
  [0.402, 0.93],
  [0.401, 1.51],
  [0.395, 2.14],
  [0.385, 2.42],
  [0.372, 2.66],
  [0.347, 2.88],
  [0.319, 3.05],
  [0.286, 3.21],
  [0.244, 3.36],
  [0.192, 3.51],
  [0.14, 3.62],
  [0.084, 3.7],
  [0.04, 3.737],
  [0, 3.75],
];
function radiusAt(y) {
  const i = sections.findIndex(([, h]) => h > y);
  if (i < 1) return i === 0 ? 0.38 : 0;
  const [a, ay] = sections[i - 1],
    [b, by] = sections[i];
  return T.MathUtils.lerp(a, b, (y - ay) / (by - ay));
}

// The raised flight deck blends into the pressure shell. Glazing and its
// gaskets are separate curved panels that follow this same cross section.
function skin(angle, y, offset = 0) {
  const r = radiusAt(y) + offset;
  const hood = 0.078 * Math.exp(-(((y - 2.77) / 0.395) ** 2)) * Math.max(0, Math.cos(angle)) ** 2;
  return [Math.sin(angle) * r, y, Math.cos(angle) * r + hood];
}
function surface(cols, rows, get) {
  const positions = [],
    indices = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      positions.push(...get(i / cols, j / rows));
      if (i === cols || j === rows) continue;
      const a = j * (cols + 1) + i,
        b = a + cols + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setIndex(indices);
  mesh.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  mesh.computeVertexNormals();
  return mesh;
}

export function rocket(parent, rand, year) {
  const ship = new T.Group();
  ship.name = 'Orbiter • ' + year;
  parent.add(ship);
  const parts = [];
  function piece(geometry, color, finish = PAINT, x = 0, y = 0, z = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute('uv');
    if (!g.attributes.normal) g.computeVertexNormals();
    g.translate(x, y, z);
    const dye = new Float32Array(g.attributes.position.count * 4);
    const c = new T.Color(color);
    for (let i = 0; i < dye.length; i += 4) dye.set([c.r, c.g, c.b, finish], i);
    g.setAttribute('coat', new T.BufferAttribute(dye, 4));
    parts.push(g);
  }
  function lathe(profile, color, finish = PAINT, segments = 48) {
    piece(
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        segments,
      ),
      color,
      finish,
    );
  }
  function ring(y, d, c = steel) {
    piece(new T.TorusGeometry(radiusAt(y) + 0.002, d, 6, 48).rotateX(Math.PI / 2), c, METAL, 0, y);
  }
  function box(x, y, z, w, h, d, c, finish = PAINT) {
    piece(new T.BoxGeometry(w, h, d), c, finish, x, y, z);
  }
  const stations = sections.flatMap(([, y], i) =>
    i ? [0.25, 0.5, 0.75, 1].map((u) => T.MathUtils.lerp(sections[i - 1][1], y, u)) : [y],
  );
  const skinMesh = surface(64, stations.length - 1, (u, v) =>
    skin((u - 0.5) * Math.PI * 2, stations[Math.round(v * (stations.length - 1))]),
  );
  piece(skinMesh, ceramic, BARREL);
  lathe(
    [
      [0.187, 3.529],
      [0.15, 3.611],
      [0.101, 3.691],
      [0.064, 3.728],
      [0.03, 3.748],
      [0, 3.752],
    ],
    insulation,
    TILE,
  );
  ring(0.428, 0.015);
  ring(0.69, 0.009);
  ring(0.723, 0.005, copper);
  ring(1.86, 0.008, 0x617186);
  ring(1.886, 0.004);
  // A faceted, wraparound windscreen. The front panes are wider at the sill.
  for (const sign of [-1, 1]) {
    function pane(start, end, lower, upper, offset, color, kind) {
      const glass = surface(10, 6, (u, v) => {
        const f = sign === 1 ? u : 1 - u;
        const a = T.MathUtils.lerp(start, end, f) * (1 - 0.115 * v);
        const y = T.MathUtils.lerp(lower, upper, v) - 0.19 * a ** 1.48;
        return skin(a * sign, y, offset);
      });
      piece(glass, color, kind);
    }
    pane(0, 1.51, 2.69, 3.095, 0.013, insulation, TILE);
    for (const [a, b] of [
      [0.025, 0.651],
      [0.681, 1.05],
      [1.086, 1.412],
    ]) {
      pane(a, b, 2.743, 3.044, 0.018, steel, METAL);
      pane(a + 0.019, b - 0.019, 2.755, 3.03, 0.024, 0x13355b, GLASS);
    }
  }
  // Tapered double-delta airfoils. Rounded leading edges are modeled down
  // to the dark heat shield on the underside, including their shadow lines.
  for (const sign of [-1, 1]) {
    const strips = [
      [0.225, 0.385, 2.16, 0.079, 0.025],
      [0.387, 0.376, 1.91, 0.074, -0.012],
      [0.47, 0.373, 1.65, 0.058, -0.025],
      [0.54, 0.371, 1.496, 0.046, -0.039],
      [0.682, 0.373, 1.28, 0.04, -0.046],
      [1.051, 0.321, 0.827, 0.026, -0.04],
      [1.178, 0.33, 0.656, 0.019, -0.027],
      [1.22, 0.37, 0.563, 0.014, -0.013],
    ];
    const wing = surface(strips.length - 1, 24, (u, v) => {
      const [x, trailing, leading, thick, z] =
        strips[Math.round((sign > 0 ? u : 1 - u) * (strips.length - 1))];
      const a = (v - 0.5) * 2 * Math.PI;
      const t = 0.5 + 0.5 * Math.cos(a);
      return [x * sign, T.MathUtils.lerp(trailing, leading, t), z - thick * Math.sin(a) * (0.62 + 0.74 * t)];
    });
    // The front face points toward +Z on the top half.
    piece(wing, ceramic, WING);
    const spine = new T.CatmullRomCurve3(strips.map(([x, , y, , z]) => new T.Vector3(x * sign, y, z)));
    piece(new T.TubeGeometry(spine, 32, 0.021, 6, false), insulation, TILE);
    // Wingtip fins are canted outboard. On a bank the lower heat shield
    // and the top of the opposite wing become visible at the same time.
    const fin = (x, y, z, scale, lean, base) => {
      const profile = new T.Shape();
      profile.moveTo(0, 0);
      profile.lineTo(0.09, -0.019);
      profile.lineTo(0.433, 0.042);
      profile.lineTo(0.433, 0.173);
      profile.lineTo(0.083, 0.681);
      profile.lineTo(0, 0.824);
      profile.closePath();
      const fin = new T.ExtrudeGeometry(profile, {
        depth: 0.021,
        bevelEnabled: true,
        bevelThickness: 0.007,
        bevelSize: 0.007,
        bevelSegments: 2,
      });
      fin
        .translate(0, 0, -0.0105)
        .scale(scale, scale, scale)
        .rotateY(sign > 0 ? -lean : lean - Math.PI);
      piece(fin, base, PAINT, x * sign, y, z);
    };
    fin(1.15, 0.344, -0.026, 0.44, 0.99, scarlet);
    // Shoulder pods, access panels, reaction jets and vertical stabilizers.
    const pod = new T.LatheGeometry(
      [
        [0, 0.393],
        [0.099, 0.396],
        [0.14, 0.45],
        [0.147, 0.73],
        [0.139, 1.19],
        [0.101, 1.45],
        [0.064, 1.55],
        [0, 1.604],
      ].map((v) => new T.Vector2(...v)),
      28,
    );
    const podX = 0.414 * sign;
    piece(pod.scale(0.94, 1, 1.12), ceramic, PAINT, podX, 0, 0.102);
    fin(0.411, 0.56, 0.241, 0.9, 1.275, scarlet);
    piece(new T.CylinderGeometry(0.126, 0.112, 0.133, 24), insulation, TILE, podX, 0.401, 0.102);
    piece(new T.CylinderGeometry(0.109, 0.124, 0.098, 24), steel, METAL, podX, 0.3, 0.102);
    piece(new T.CylinderGeometry(0.08, 0.099, 0.103, 24), insulation, TILE, podX, 0.286, 0.102);
    for (let n = 0; n < 3; n++) {
      box(podX, 0.83 + 0.075 * n, 0.257, 0.124, 0.037, 0.016, insulation, TILE);
      box(podX, 0.839 + 0.075 * n, 0.267, 0.126, 0.011, 0.012, steel, METAL);
    }
    for (let n = 0; n < 2; n++) {
      const a = sign * (0.83 + n * 0.18);
      const y = 3.239 - 0.029 * n;
      piece(
        new T.CylinderGeometry(0.026, 0.031, 0.013, 12).rotateX(Math.PI / 2).rotateY(a),
        insulation,
        TILE,
        ...skin(a, y, 0.004),
      );
    }
    const angle = sign * 0.94;
    piece(new T.BoxGeometry(0.048, 1.012, 0.042).rotateY(angle), steel, METAL, ...skin(angle, 1.328, 0.006));
    piece(new T.BoxGeometry(0.027, 0.95, 0.03).rotateY(angle), 0x4f5463, TILE, ...skin(angle, 1.328, 0.019));
  }
  const power = { value: 0 },
    time = { value: 0 };
  const ignite = engine(ship, piece, power, time);
  const material = new T.ShaderMaterial({
    uniforms: { power, time, decal: { value: markings(rand, year) } },
    vertexShader: `
      attribute vec4 coat;
      varying vec4 paint;
      varying vec3 N,V,p;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        V=-mv.xyz;N=normalMatrix*normal;p=position;paint=coat;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: hullFragment,
  });
  const shell = new T.Mesh(mergeGeometries(parts), material);
  ship.add(shell);
  parts.forEach((g) => g.dispose());
  function update(t, throttle) {
    power.value = T.MathUtils.clamp(throttle, 0, 1);
    time.value = t;
    ignite(t, power.value);
  }
  update(0, 0);
  return { ship, update };
}
