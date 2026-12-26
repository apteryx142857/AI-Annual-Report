import * as T from 'three';

// Work in linear light until the final pass. Small render targets let the
// highlights spread over a large area without a large blur kernel.
export function optics(renderer) {
  const floating = renderer.extensions.has('EXT_color_buffer_float');
  const buffer = (depth = false) =>
    new T.WebGLRenderTarget(1, 1, {
      type: floating ? T.HalfFloatType : T.UnsignedByteType,
      colorSpace: floating ? T.LinearSRGBColorSpace : T.SRGBColorSpace,
      depthBuffer: depth,
      samples: depth ? Math.min(2, renderer.capabilities.maxSamples) : 0,
    });
  const full = buffer(true),
    levels = [buffer(), buffer(), buffer(), buffer()];
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (uniforms, shader) =>
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 v;\n' + shader,
    });
  const down = pass(
    { src: { value: null }, stepUV: { value: new T.Vector2() }, first: { value: 0 } },
    `
    uniform sampler2D src;
    uniform vec2 stepUV;
    uniform float first;
    vec3 tap(vec2 delta){
      vec3 c = texture2D(src,v+delta*stepUV).rgb;
      float peak = max(c.r,max(c.g,c.b));
      return min(c,vec3(5.))*mix(1.,smoothstep(.16,1.1,peak),first);
    }
    void main(){
      vec3 light=tap(vec2(0.))*.20;
      light+=(tap(vec2(1.,1.))+tap(vec2(-1.,1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,-1.)))*.13;
      light+=(tap(vec2(2.,0.))+tap(vec2(-2.,0.))+tap(vec2(0.,2.))+tap(vec2(0.,-2.)))*.07;
      gl_FragColor=vec4(light,1.);
    }`,
  );
  const finish = pass(
    {
      src: { value: full.texture },
      bloom: { value: levels.map((b) => b.texture) },
      rush: { value: 0 },
      focus: { value: new T.Vector2() },
      exposure: { value: 1 },
    },
    `
    uniform sampler2D src,bloom[4];
    uniform float rush,exposure;
    uniform vec2 focus;
    vec3 soft(sampler2D tex, vec2 uv){
      vec2 d=.52/vec2(textureSize(tex,0));
      return .25*(texture2D(tex,uv+d).rgb+texture2D(tex,uv-d).rgb
        +texture2D(tex,uv+vec2(-d.x,d.y)).rgb+texture2D(tex,uv+vec2(d.x,-d.y)).rgb);
    }
    void main(){
      vec2 r=v-.5;
      vec3 c=texture2D(src,v).rgb;
      if(abs(rush)>.015){
        vec2 delta=(focus-v)*rush*.009;
        vec3 smear=texture2D(src,v+delta).rgb+texture2D(src,v+delta*2.).rgb+
          texture2D(src,v+delta*3.).rgb+texture2D(src,v+delta*4.).rgb;
        c=mix(c,smear*.25,.68*smoothstep(.025,.48,length(v-focus))*abs(rush));
      }
      vec3 glow=soft(bloom[0],v)*.20+soft(bloom[1],v)*.24+soft(bloom[2],v)*.31+soft(bloom[3],v)*.43;
      c=(c+glow*(.255+.2*abs(rush)))*exposure;
      c*=1.-.38*dot(r,r);
      // A soft shoulder preserves highlights on the sunlit side of the hull.
      vec3 hot=max(c-.56,vec3(0.));
      c=min(c,vec3(.56))+.44*(1.-exp(-hot*2.27));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
      gl_FragColor.rgb+=(noise-.5)*.011;
    }`,
  );
  function renderTo(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, cam);
  }
  return {
    resize(w, h) {
      full.setSize(w, h);
      levels.forEach((b, i) => b.setSize(Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2))));
    },
    render(scene, camera, rush, x, y, exposure) {
      renderer.setRenderTarget(full);
      renderer.render(scene, camera);
      let prev = full;
      for (const level of levels) {
        down.uniforms.src.value = prev.texture;
        down.uniforms.first.value = +(prev === full);
        down.uniforms.stepUV.value.set(1.4 / prev.width, 1.4 / prev.height);
        renderTo(down, level);
        prev = level;
      }
      finish.uniforms.focus.value.set(x, y);
      finish.uniforms.rush.value = rush;
      finish.uniforms.exposure.value = exposure;
      renderTo(finish, null);
    },
  };
}
