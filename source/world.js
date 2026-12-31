import { towerPicker } from './towers';
import * as T from 'three';
import { cosmos } from './cosmos';
import { year, group, orbit, galaxy, clock, tide, city, letters, satellites } from './objects';
import { optics } from './optics';
import { path, waypoints, motes, wake, journey } from './flight';
import { rocket } from './rocket';
const { sin, cos, max, min } = Math,
  clamp = (x) => min(max(0, x), 1),
  mix = (x, y, t) => x + (y - x) * t;
export function world(canvas, stats, getState) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(40, 1, 0.1, 2400);
  let seed = 216456;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const u = cosmos(scene, rand, () => {
    dirty = true;
  });
  const amb = new T.HemisphereLight(0xe6f5ff, 0xffc2a3, 1.64),
    key = new T.DirectionalLight(0xffefcf, 2.72),
    back = new T.DirectionalLight(0xff8b42, 3.7);
  key.position.set(-6, 8, 6);
  back.position.set(1, 1, -3);
  scene.add(amb, key, back);
  const { ship, update } = rocket(scene, rand, stats.year);
  const scenes = waypoints.map(() => group(scene));
  const art = scenes.map((g, i) =>
    group(g, 0, -[2.48, 0, 4.17, 3.25, 2.37, 0, 0, 3.95, 0][i], i === 4 ? 3.7 : 0),
  );
  const orbits = [orbit(scenes[0], 11.6, 0.24, 0.191), orbit(scenes[0], 12.2, 0.24, 0.192, 0x83b7ec)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const anim = [
    year(art[0], stats.year),
    galaxy(art[1], stats.daily, rand),
    clock(art[2], stats.hours),
    tide(art[3], stats.months),
    city(art[4], stats.areas, rand),
    null, // The spectrum is a screen-space chart above the horizon.
    satellites(art[6], () => getState().signal, reduced, stats.deviceCount),
    stats.hasLetter ? letters(art[7], rand) : null,
    null,
  ];
  // Two separate orbits. The moon crosses the sky while the Earth descends
  // behind the foreground, instead of interpolating one texture into the other.
  // Earth x, limb y, radius, sun strength, sky tint, moon x, y, radius, camera roll.
  const shots = [
    [0.07, -0.169, 1.51, 1, 0.08, 0.87, 0.4, 0.061, 0.02],
    [0.54, -0.338, 0.57, 0.06, 0.61, 0.47, 0.68, 0.069, -0.04],
    [-0.38, -0.52, 0.64, 0.18, 0.14, 0.348, 0.19, 0.157, 0.05],
    [0.14, -0.283, 1.22, 0.83, 0.56, 0.65, 0.21, 0.082, -0.08],
    [0.43, -0.414, 0.36, 0.16, 0.96, -0.61, 0.31, 0.081, 0.03],
    [-0.105, -0.406, 1.68, 0.57, 0.24, -0.046, 0.303, 0.05, 0.027],
    [0.39, 0.118, 0.3, 0.12, 0.12, 0.66, 0.12, 0.091, -0.07],
    [0.62, -0.407, 0.63, 0.02, 0.71, 0.368, 0.244, 0.096, 0.035],
    [0.008, -0.03, 0.296, 0.68, 0.32, 0.74, 0.18, 0.094, 0],
  ];
  const pick = towerPicker(stats.areas, cam, art[4]);
  let stationVisible = false;
  const post = optics(renderer),
    dust = motes(scene, rand),
    exhaust = wake(scene);
  const cold = new T.Color(0x72bcff);
  const initial = getState().index;
  const travel = journey(initial),
    anchor = new T.Vector3(),
    aim = new T.Vector3();
  let w,
    h,
    portrait,
    dirty = true,
    last = 0,
    time = 0,
    old = -1,
    memoStart = -8,
    prevMemo = -1;
  let pointerX = 0,
    pointerY = 0,
    px = 0,
    py = 0,
    halted = false,
    cap = 1.54,
    fpStart = performance.now(),
    framesDrawn = 0;
  const smooth = (a, b, v) => T.MathUtils.smoothstep(v, a, b);
  function setup() {
    w = window.innerWidth;
    h = window.innerHeight;
    portrait = w / h < 1.08;
    const ratio = min(devicePixelRatio, cap, Math.sqrt(2400000 / (w * h)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(u.screen.value);
    post.resize(u.screen.value.x, u.screen.value.y);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    dirty = true;
  }
  window.addEventListener('resize', setup);
  canvas.addEventListener('webglcontextlost', () => {
    halted = true;
    canvas.dispatchEvent(new Event('unsupported'));
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      pointerX = e.clientX / w - 0.5;
      pointerY = e.clientY / h - 0.5;
    }
  });
  setup();
  function draw(now) {
    if (halted) return;
    requestAnimationFrame(draw);
    const { index, month, hour, port, memo, paused } = getState();
    if (document.hidden || paused || now - last > 500) {
      fpStart = last = now;
      framesDrawn = 0;
      if (document.hidden || paused) return;
    }
    if (old !== index || memo !== prevMemo) {
      old = index;
      memoStart = time;
      prevMemo = memo;
      dirty = true;
    }
    if (!dirty && (reduced || now - last < 1000 / 65)) return;
    const dt = min(0.4, max(0, (now - last) / 1000));
    last = now;
    time += dt;
    dirty = false;
    framesDrawn++;
    if (now - fpStart > 2350) {
      if (framesDrawn < 55 && cap > 0.86 && !reduced) {
        cap = max(0.82, cap * 0.81);
        setup();
      }
      fpStart = now;
      framesDrawn = 0;
    }
    const t = reduced ? 0 : time;
    const { stage, rush } = travel(t, index, reduced);
    const fast = Math.abs(rush),
      intro = reduced || initial !== 0 ? 0 : 1 - T.MathUtils.smootherstep(t, 0, 2.4);
    const base = Math.min(shots.length - 2, Math.floor(stage)),
      f = stage - base;
    const shot = shots[base].map((n, i) => mix(n, shots[base + 1][i], f * f * (3 - 2 * f)));
    const [planetX, limb, radius, sun, palette, mx, my, mr, roll] = shot;
    const ar = cam.aspect,
      frameWidth = min(ar, 1.77);
    const inertia = reduced ? 0 : 1 - Math.exp(-dt * 3.8);
    px = mix(px, pointerX, inertia);
    py = mix(py, pointerY, inertia);
    path.getPoint(stage / (waypoints.length - 1), anchor);
    const ys = 16.2,
      xs = ar * ys,
      camZ = ys / (2 * Math.tan((cam.fov * Math.PI) / 360));
    const driftX = 0.58 * sin(t * 0.29) + px * 2.96,
      driftY = 0.34 * sin(t * 0.42) + py * 1.28;
    const bend = sin(stage * Math.PI);
    const lean = 0.11 * bend + 0.055 * rush;
    const swing = (portrait ? 1.1 : 2.6) * bend;
    cam.position.copy(anchor);
    cam.position.x += driftX + swing;
    cam.position.y += driftY - 1.88 * intro + 1.46 * fast;
    cam.position.z += camZ + cos(t * 0.25) * 0.32 - 3.05 * intro;
    aim.set(0.45 * driftX + 0.4 * swing, driftY * 0.36 + 1.78 * rush - 1.21 * intro, -0.6).add(anchor);
    cam.lookAt(aim);
    cam.rotateZ(lean + 0.012 * sin(t * 0.21) - intro * 0.1);
    const calendar = portrait ? 1 - smooth(0, 1, Math.abs(stage - 3)) : 0;
    u.body.value.set(
      planetX * frameWidth,
      limb - radius - 0.156 * fast + 0.14 * intro - 0.109 * calendar,
      radius,
    );
    // Leave open sky for the three lines, keeping the envelope out of view
    // until the reader advances to the letter.
    const reading = stats.hasQuotes ? 1 - smooth(0, 0.47, Math.abs(stage - 6.5)) : 0;
    const spectrum = max(reading, 1 - smooth(0, 0.82, Math.abs(stage - 5)));
    const atlasOffset = portrait ? spectrum : 0;
    u.satellite.value.set(
      (mx + 0.375 * atlasOffset) * frameWidth,
      my + 0.12 * bend + 0.022 * atlasOffset,
      mr * (1 - 0.4 * atlasOffset),
    );
    u.pan.value.set(0.008 * driftX + 0.009 * swing, 0.008 * driftY + 0.006 * sin(t * 0.21));
    u.bank.value = roll + lean * 0.85 - 0.084 * intro + 0.008 * sin(t * 0.18);
    u.flare.value = sun * (1 + 0.1 * sin(0.37 * t)) * (1 - 0.6 * calendar);
    u.spin.value = stage;
    u.palette.value = palette;
    u.launch.value = fast;
    u.time.value = t;
    // Light grazes the scenery as the camera climbs from twilight into orbit.
    key.position.set(-8 + 4 * sin(0.37 * t + stage), 7 + 1.7 * cos(0.22 * t), 5.4 - 3 * fast);
    key.intensity = 2.37 + 0.31 * sun;
    back.intensity = 3.85 + sun * 2.6;
    amb.intensity = 1.28;
    back.color.set(0xff9f52).lerp(cold, 1 - sun);
    scenes.forEach((g, i) => {
      const delta = i - stage;
      g.visible = delta >= -0.82 && delta < 0.98 && reading < 1;
      if (!g.visible) return;
      const cover = i === 0;
      const scale = cover
        ? min(0.99, (xs * (portrait ? 0.83 : 0.578)) / 18.2)
        : min(
            i === 4 ? 0.695 : 1,
            (xs * (portrait ? 0.78 : i === 4 ? 0.435 : 0.463)) / (i === 4 ? 17 : 13.3),
            portrait ? 0.47 : 1,
          );
      const offset = cover || portrait ? 0 : xs * 0.206;
      let height = cover ? (portrait ? 1.39 : 0.83) : portrait ? -3.43 : 0.36;
      // Leave space between the notes and the 3D scene on short phones.
      if (portrait && (i === 2 || i === 3)) {
        const compact = 1 - smooth(570, 790, h);
        height += i === 3 ? 0.07 - 0.66 * compact : -0.28 * compact;
      }
      if (i === 7 && !reduced) height += 0.15 * sin(clamp((time - memoStart) / 0.83) * Math.PI);
      const approach = 1 - smooth(0.28, 0.98, delta);
      g.position.copy(waypoints[i]);
      g.position.x += offset;
      g.position.y += height;
      g.scale.setScalar(scale * max(0.001, approach * (1 - reading)));
      g.rotation.set(
        i === 4 ? 0.244 : i === 1 ? 0.18 : i === 3 ? 0.08 : 0,
        delta * (i === 4 ? -0.42 : 0.22) + 0.043 * sin(t * 0.31 + i),
        0.018 * cos(t * 0.32 + i) + delta * 0.04,
      );
      if (anim[i]) anim[i](t, 1 - smooth(0.025, 0.83, delta), month, memo, hour, port, reduced, dt);
    });
    orbits.forEach((o, i) => (o.rotation.y = t * (0.11 + i * 0.045) + i * 3.1 + 0.25));
    // The camera catches up with the nozzle before the next object passes
    // the lens. Retreat into depth during the second half of the manoeuvre.
    const cover = 1 - smooth(0, 1, stage),
      end = smooth(waypoints.length - 2, waypoints.length - 1, stage),
      cruise = 1 - cover - end;
    const near = min(xs * (portrait ? 0.177 : 0.289), 8.35);
    const x0 =
      near * cover +
      xs * (0.257 - (portrait ? 0.58 : 0.3) * spectrum) * cruise -
      (portrait ? 0.48 : 1.05) * end;
    const y0 =
      (portrait ? -2.07 : -1.37) * cover +
      ((portrait ? -5.15 : -3.87) - (portrait ? 0.71 : 2.12) * spectrum) * cruise -
      (portrait ? 2.79 : 2.53) * end;
    const sc =
      (portrait ? min(0.65, ar * 1.25) : min(1.02, 0.62 * ar)) * cover +
      (portrait ? 0.245 : 0.35) * (1 - 0.48 * spectrum) * cruise +
      (portrait ? 0.63 : 0.85) * end;
    const thrust = fast * (1 + 0.15 * sin(stage * 2 * Math.PI));
    const boost = fast * min(1, ar * 1.76);
    const bx = mix(x0, xs * (0.132 + 0.07 * cos(2.8 * stage)), fast);
    const by = mix(y0, 0.92 * sin(stage * 3.6) - 0.34, fast);
    const bz = 3.2 + 1.1 * end + boost * (3.11 + 1.46 * sin(stage * Math.PI * 2));
    ship.position
      .set(bx + 0.106 * sin(t * 0.64) + 0.48 * swing, by + 0.16 * sin(t * 0.92) + 0.72 * fast, bz)
      .add(anchor);
    const flyby = (1 - smooth(0.49, 0.91, stage)) * boost * boost;
    ship.scale.setScalar(mix(sc, portrait ? 0.65 : 1.17, boost) + (portrait ? 0.29 : 0.84) * flyby);
    ship.rotation.set(
      -0.09 + 0.08 * sin(t * 0.39) - 1.01 * fast + 0.28 * flyby,
      -0.16 + 0.24 * cos(t * 0.47) + 0.54 * bend,
      -0.61 + 0.052 * sin(t * 0.6) + 0.51 * fast + 0.32 * bend,
      'ZXY',
    );
    update(t, 0.46 + 0.51 * thrust + 0.022 * sin(t * 2.4));
    dust(t, fast, u.screen.value.y);
    exhaust(ship, t, dt, fast, u.screen.value.y);
    stationVisible = index === 4 && Math.abs(stage - 4) < 0.02;
    post.render(scene, cam, rush, 0.5 + 0.09 * bend, 0.53, 1 + 0.016 * sun + 0.05 * fast);
    canvas.classList.add('shown');
  }
  requestAnimationFrame(draw);
  return {
    envelopePose() {
      const envelope = art[7].children[0];
      if (!envelope || halted || old !== 7) return null;
      const screen = (x) => {
        const p = new T.Vector3(x,0,0).applyMatrix4(envelope.matrixWorld).project(cam);
        return { x:(p.x+1)*w/2, y:(1-p.y)*h/2 };
      };
      const a = screen(-1.31), b = screen(1.31), center = screen(0);
      if (center.x<0 || center.x>w || center.y<0 || center.y>h) return null;
      return {...center, width:Math.hypot(b.x-a.x,b.y-a.y),angle:Math.atan2(b.y-a.y,b.x-a.x)};
    },
    towerAt(x, y) {
      return !halted && stationVisible ? pick(x, y) : -1;
    },
    render() {
      dirty = true;
    },
  };
}
