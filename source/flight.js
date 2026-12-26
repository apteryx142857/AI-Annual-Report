import * as T from 'three';

export function flightTime(from, to) {
  if (from === to) return 0;
  return (
    (from === 0 || to === waypoints.length - 1 ? 2.95 : 2.28) + 0.12 * Math.min(3, Math.abs(to - from) - 1)
  );
}

// Each waypoint is where the camera settles. The data objects remain anchored
// along this trajectory, so the camera really overtakes them during the flight.
export const waypoints = [
  [0, 0, 0],
  [10, 16, -39],
  [-3, 22, -81],
  [-15, 9, -120],
  [-25, 20, -158],
  [-38, 35, -197],
  [-48, 21, -239],
  [-58, 24, -278],
  [-70, 56, -318],
].map((p) => new T.Vector3(...p));
export const path = new T.CatmullRomCurve3(waypoints, false, 'catmullrom', 0.76);

// A reversible flight. Re-targeting midway samples the actual sub-chapter
// position, carrying forward only the velocity that points towards the target.
export function journey(initial = 0) {
  let stage = initial,
    target = initial,
    start = 0,
    span = 0,
    origin = initial,
    rate = 0,
    impulse = 0,
    carried = 0,
    rush = 0;
  return (time, index, still) => {
    if (still) return { stage: index, rush: 0 };
    if (target !== index) {
      carried = rush;
      origin = stage;
      start = time;
      span = flightTime(target, index);
      target = index;
      const length = target - origin;
      impulse = length ? T.MathUtils.clamp((rate * span) / length, 0, 2) : 0;
    }
    const k = span ? Math.min(1, (time - start) / span) : 1;
    const response = k * k * (3 - 2 * k) + impulse * k * (1 - k) * (1 - k);
    stage = origin + (target - origin) * response;
    rate = span ? ((target - origin) * (1 - k) * (6 * k + impulse * (1 - 3 * k))) / span : 0;
    const speed = Math.sign(target - origin) * Math.sin(Math.PI * k) ** 2;
    rush = T.MathUtils.clamp(carried * (1 - T.MathUtils.smoothstep(k, 0, 0.32)) + speed, -1, 1);
    return { stage, rush };
  };
}

// The smallest particles are actual points at different world depths. During a
// dolly the near grains pass the lens much faster than the distant star field.
export function motes(scene, rand) {
  const points = new T.BufferGeometry(),
    vertices = [],
    sizes = [];
  for (let i = 0; i < 2250; i++) {
    const u = rand(),
      center = path.getPoint(u);
    vertices.push(
      center.x + (rand() - 0.5) * 61,
      center.y + (rand() - 0.5) * 39,
      center.z + 12 - 64 * rand(),
    );
    sizes.push(0.18 + rand() ** 4, rand() * 6.28);
  }
  points.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  points.setAttribute('seed', new T.Float32BufferAttribute(sizes, 2));
  const clock = { value: 0 },
    rush = { value: 0 },
    pixels = { value: 1 };
  const dust = new T.Points(
    points,
    new T.ShaderMaterial({
      uniforms: { clock, rush, pixels },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
    attribute vec2 seed;
    uniform float clock,pixels,rush;
    varying float energy,heat;
    void main(){
      vec3 p=position+vec3(.39*sin(clock*.36+seed.y),.45*cos(clock*.43+seed.y),.19*sin(clock*.62+seed.y));
      vec4 view=modelViewMatrix*vec4(p,1.);
      float d=-view.z;
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(seed.x*pixels*.085/max(1.,d),1.35,36.);
      heat=fract(seed.y*64.1);
      energy=(.29+1.44*rush)*seed.x*smoothstep(1.,7.,d)*(1.-smoothstep(18.,68.,d));
    }`,
      fragmentShader: `
    varying float energy,heat;
    void main(){
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(mix(vec3(.44,.73,1.),vec3(1.,.61,.31),heat),energy*(exp(-r*r*33.)+.11*exp(-r*r*10.)));
    }`,
    }),
  );
  scene.add(dust);
  return (t, p, h) => {
    clock.value = t;
    rush.value = p;
    pixels.value = h;
  };
}

// Each point on the trail is a previous nozzle location, in world space.
// The exhaust expands as it cools. A turn leaves a curved wake behind the ship.
export function wake(scene) {
  const N = 58,
    pos = new Float32Array(N * 3),
    age = new Float32Array(N);
  const geometry = new T.BufferGeometry();
  const location = new T.BufferAttribute(pos, 3),
    intensity = new T.BufferAttribute(age, 1);
  geometry.setAttribute('position', location);
  geometry.setAttribute('life', intensity);
  const pixels = { value: 1 };
  const plume = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms: { pixels },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
    uniform float pixels;
    attribute float life;
    varying float heat;
    void main(){
       heat=life;
       vec4 v=modelViewMatrix*vec4(position,1.);
       gl_Position=projectionMatrix*v;
       gl_PointSize=clamp((.87-.6*heat)*pixels/max(.1,-v.z),1.,160.);
    }`,
      fragmentShader: `
    varying float heat;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float r=dot(p,p);
      float glow=exp(-r*34.)+.13*exp(-r*12.);
      gl_FragColor=vec4(mix(vec3(.21,.39,1.),vec3(1.,.38,.068),heat*heat),glow*.098*heat);
    }`,
    }),
  );
  plume.frustumCulled = false;
  scene.add(plume);
  const old = new T.Vector3(),
    end = new T.Vector3(),
    point = new T.Vector3();
  let initialized = false;
  return (ship, t, dt, p, screenH) => {
    pixels.value = screenH;
    end
      .set(0, -1.5 - 0.6 * p, 0)
      .applyQuaternion(ship.quaternion)
      .multiplyScalar(ship.scale.x)
      .add(ship.position);
    if (!initialized || old.distanceTo(end) > 14) {
      old.copy(end);
      age.fill(0);
    }
    initialized = true;
    const count = Math.min(N, Math.max(1, Math.ceil(dt * 100)));
    pos.copyWithin(count * 3, 0);
    age.copyWithin(count, 0);
    for (let i = count; i < N; i++) age[i] *= Math.exp(-dt * 5.9);
    for (let i = 0; i < count; i++) {
      point.lerpVectors(end, old, i / count).toArray(pos, i * 3);
      age[i] = p * p;
    }
    old.copy(end);
    plume.visible = p > 0.05;
    location.needsUpdate = intensity.needsUpdate = true;
  };
}
