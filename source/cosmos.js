import * as T from 'three';
import day from './art/earth_atmos_2048.webp';
import lamps from './art/earth_lights_2048.webp';
import clouds from './art/earth_clouds_1024.webp';
import moon from './art/moon_1024.webp';
import fragment from './sky.glsl';
export function cosmos(scene, rand, redraw) {
  const noise = new T.DataTexture(
    Uint8Array.from({ length: 256 * 256 * 4 }, () => rand() * 256),
    256,
    256,
  );
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.minFilter = T.LinearMipmapLinearFilter;
  noise.magFilter = T.LinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  const loader = new T.TextureLoader();
  function texture(src) {
    const v = loader.load(src, redraw);
    v.wrapS = T.RepeatWrapping;
    return { value: v };
  }
  const u = {
    time: { value: 0 },
    body: { value: new T.Vector3() },
    screen: { value: new T.Vector2() },
    palette: { value: 0 },
    satellite: { value: new T.Vector3() },
    pan: { value: new T.Vector2() },
    bank: { value: 0 },
    flare: { value: 1 },
    spin: { value: 0 },
    launch: { value: 0 },
    stars: { value: noise },
    day: texture(day),
    lamps: texture(lamps),
    clouds: texture(clouds),
    moon: texture(moon),
  };
  const sky = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,1.,1.);}',
      fragmentShader: fragment,
      depthWrite: false,
      depthTest: false,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10000;
  scene.add(sky);
  return u;
}
