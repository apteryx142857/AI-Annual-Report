import {
  CanvasTexture,
  DoubleSide,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from 'three';

const clamp = (t) => Math.min(1, Math.max(0, t));
function ease(a, b, t) {
  const x = clamp((t - a) / (b - a));
  return x * x * x * (10 + x * (-15 + 6 * x));
}

// Bend a continuous sheet about two finite-radius creases. Integrating the
// tangent along the stock keeps the arc length unchanged as each flap opens.
const vertex = `
uniform float heightPx, upper, lower;
varying vec2 page;
varying vec3 lightNormal;
varying float shade;
void main() {
  page = uv;
  vec3 p=position;
  float side=sign(p.y);
  float flap=side>0.0 ? upper:lower;
  float d=max(0.,abs(p.y)-heightPx/6.);
  float a=flap*3.137;
  float ripple=sin(a);
  float radius=(side>0.0 ? 0.008:0.0026)*heightPx;
  // A slight lag at the opposite corner as the paper gives under its own weight.
  a+=ripple*(uv.x-.5)*.19*side;
  float bend=min(d,radius*a);
  float angle=bend/radius;
  float rest=d-bend;
  float z=radius*(1.-cos(angle));
  float y=radius*sin(angle);
  float curl=ripple*rest/heightPx*1.07;
  float chord=rest*(1.-curl*curl/24.);
  y+=chord*cos(angle+curl*.5);
  z+=chord*sin(angle+curl*.5);
  angle+=curl;
  p.y+=side*(y-d);
  p.z+=z;
  float leaf=sin(upper*3.14159)+sin(lower*3.14159);
  float bow=leaf*(uv.x-.5)*.125;
  p.z+=position.x*bow;
  lightNormal=normalMatrix*normalize(vec3(-2.*bow,-side*sin(angle),cos(angle)));
  // Soft occlusion falls across the section below each moving leaf.
  float shadow=0.;
  if(d<.01) {
    float fromTop=1.-(uv.y-1./3.)*3.;
    float fromBottom=1.-fromTop;
    float reach=-cos(lower*3.14159)+.32*sin(lower*3.14159);
    shadow=.33*(1.-smoothstep(reach-.2,reach+.24,fromBottom));
    shadow+=.24*(1.-smoothstep(0.,.1,fromTop))*upper;
  } else if(side<0.) {
    float reach=-cos(upper*3.14159)+.33*sin(upper*3.14159);
    shadow=.36*(1.-smoothstep(reach-.15,reach+.24,uv.y*3.))*lower;
  }
  shade=1.-shadow;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragment = `
uniform sampler2D face, reversePage;
uniform float settle;
varying vec2 page;
varying vec3 lightNormal;
varying float shade;
void main(){
  vec3 norm=normalize(lightNormal)*(gl_FrontFacing?1.:-1.);
  vec3 color=gl_FrontFacing?texture2D(face,page).rgb:texture2D(reversePage,page).rgb;
  float diffuse=dot(norm,normalize(vec3(-.45,.64,.81)));
  float warm=clamp(.67+.48*diffuse,.48,1.1);
  vec3 lit=mix(vec3(.28,.20,.15),vec3(1.0),warm)*shade;
  gl_FragColor=vec4(color*mix(lit,vec3(1.),settle),1.);
}`;

function pose(frame, w, h, angle, source) {
  const rect = frame.getBoundingClientRect(),
    cx = rect.left + rect.width / 2,
    cy = rect.top + rect.height / 2;
  const vertical = innerWidth / innerHeight < 1.08;
  const start = source || {
    x: innerWidth * (vertical ? 0.5 : 0.71),
    y: innerHeight * (vertical ? 0.72 : 0.52),
    width: w * 0.49,
    angle: 0.11,
  };
  const scale = Math.min(0.7, Math.max(0.23, (start.width / w) * 0.86));
  return (obj, t) => {
    const flight = ease(0, 2.35, t),
      settling = ease(2.05, 3.82, t);
    const x = cx + (start.x - cx) * (1 - flight),
      y = cy + (start.y - cy) * (1 - flight) - h * 0.095 * Math.sin(Math.PI * flight);
    obj.position.set(x - innerWidth / 2, innerHeight / 2 - y, 0);
    const openScale = vertical ? 0.733 : 0.82;
    const k = scale + (openScale - scale) * ease(0, 1.58, t) + (1 - openScale) * settling;
    obj.scale.setScalar(k);
    const bank = (vertical ? 0.139 : 0.255) * (1 - settling);
    obj.rotation.set(
      0.44 * (1 - flight) - 0.12 * (1 - settling),
      -0.2 * (1 - settling),
      -angle + bank + (-start.angle + angle - bank) * (1 - ease(0, 1.42, t)),
      'ZXY',
    );
  };
}

export function openFolds(dialog, frame, paper, tilt, anchor, onComplete) {
  const { w, h, front, back } = paper;
  const canvas = document.createElement('canvas');
  canvas.className = 'fold-view';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) return simpleFold(frame, paper, onComplete);
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  const scene = new Scene();
  const distance = Math.max(w, h) * 2.65;
  const camera = new PerspectiveCamera(
    (360 / Math.PI) * Math.atan(innerHeight / (2 * distance)),
    innerWidth / innerHeight,
    1,
    4 * distance,
  );
  camera.position.z = distance;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65, Math.sqrt(2500000 / (innerWidth * innerHeight))));
  renderer.setSize(innerWidth, innerHeight, false);
  // The same printed pixels are used on the moving mesh and the HTML surface.
  const uniforms = {
    face: { value: new CanvasTexture(front) },
    reversePage: { value: new CanvasTexture(back) },
    upper: { value: 1 },
    lower: { value: 1 },
    settle: { value: 0 },
    heightPx: { value: h },
  };
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    side: DoubleSide,
  });
  const leaf = new Mesh(new PlaneGeometry(w, h, 40, 240), material);
  leaf.frustumCulled = false;
  scene.add(leaf);
  const move = pose(frame, w, h, tilt, anchor);
  dialog.append(canvas);
  let elapsed = 0,
    last = 0,
    id,
    disposed = false;
  function stop() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(id);
    canvas.removeEventListener('webglcontextlost', onComplete);
    canvas.remove();
    leaf.geometry.dispose();
    material.dispose();
    uniforms.face.value.dispose();
    uniforms.reversePage.value.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  function tick(now) {
    if (disposed) return;
    if (last) elapsed += Math.min(0.13, (now - last) / 1000);
    last = now;
    if (elapsed >= 3.84) {
      onComplete();
      return;
    }
    uniforms.upper.value = 1 - ease(0.49, 2.41, elapsed);
    uniforms.lower.value = 1 - ease(1.74, 3.6, elapsed);
    uniforms.settle.value = ease(3.17, 3.74, elapsed);
    move(leaf, elapsed);
    renderer.render(scene, camera);
    id = requestAnimationFrame(tick);
  }
  canvas.addEventListener('webglcontextlost', onComplete, { once: true });
  id = requestAnimationFrame(tick);
  return stop;
}

// A CSS hinge fallback for browsers without WebGL 2.
function simpleFold(frame, { front, back }, onComplete) {
  const group = document.createElement('div');
  group.className = 'fold-fallback';
  for (let i = 0; i < 3; i++) {
    const panel = document.createElement('div');
    panel.style.top = (i * 100) / 3 + '%';
    panel.style.transformOrigin = i === 0 ? 'bottom' : 'top';
    for (const side of [front, back]) {
      const c = document.createElement('canvas');
      c.width = side.width;
      c.height = Math.ceil(side.height / 3);
      c.getContext('2d').drawImage(side, 0, (-i * side.height) / 3);
      panel.append(c);
    }
    group.append(panel);
    if (i !== 1)
      panel.animate(
        [
          { transform: 'rotateX(' + (i === 0 ? -179 : 179) + 'deg) translateZ(-2px)' },
          { transform: 'rotateX(0deg)' },
        ],
        { delay: i === 0 ? 410 : 1690, duration: 1770, fill: 'both', easing: 'ease-in-out' },
      );
  }
  frame.append(group);
  const a = group.animate(
    [
      { transform: 'scale(.5) rotate(-17deg)' },
      { transform: 'scale(.79) rotate(-11deg)' },
      { transform: 'none' },
    ],
    { duration: 3700, easing: 'ease-in-out' },
  );
  a.onfinish = onComplete;
  return () => {
    a.onfinish = null;
    group.remove();
  };
}
