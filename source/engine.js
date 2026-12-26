import * as T from 'three';

// The engine and the airframe share the same material pass. A single
// transparent integration plane represents the radiance of the whole plume.
export function engine(ship, piece, power, time) {
  const steel = 0x9caebb,
    titanium = 0x596476,
    carbon = 0x141c29;
  function turn(profile, tint, finish = 1) {
    piece(
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        48,
      ),
      tint,
      finish,
    );
  }
  // Load ring, dark insulating gap and stepped bay around the turbopumps.
  turn(
    [
      [0.302, 0.305],
      [0.364, 0.319],
      [0.381, 0.338],
      [0.381, 0.37],
      [0.375, 0.382],
    ],
    carbon,
    4,
  );
  turn(
    [
      [0.369, 0.362],
      [0.383, 0.367],
      [0.384, 0.376],
      [0.378, 0.383],
    ],
    steel,
  );
  turn(
    [
      [0.348, 0.312],
      [0.378, 0.325],
      [0.379, 0.332],
      [0.373, 0.335],
    ],
    titanium,
  );
  turn(
    [
      [0.16, 0.174],
      [0.238, 0.196],
      [0.263, 0.212],
      [0.299, 0.318],
    ],
    0x242b34,
    4,
  );
  turn(
    [
      [0.177, 0.174],
      [0.26, 0.197],
      [0.291, 0.21],
      [0.292, 0.222],
      [0.272, 0.223],
    ],
    titanium,
  );
  turn(
    [
      [0.254, 0.196],
      [0.282, 0.203],
      [0.286, 0.208],
    ],
    steel,
  );
  // Twelve short U-shaped regenerative cooling feeds run to the manifold.
  const tau = Math.PI * 2;
  const line = new T.CatmullRomCurve3([
    new T.Vector3(0, 0.32, 0.342),
    new T.Vector3(0, 0.305, 0.339),
    new T.Vector3(0.009, 0.268, 0.323),
    new T.Vector3(0.026, 0.248, 0.31),
    new T.Vector3(0.035, 0.239, 0.284),
    new T.Vector3(0.035, 0.22, 0.268),
  ]);
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    const bolt = new T.CylinderGeometry(0.0115, 0.012, 0.012, 6, 1, false)
      .rotateX(Math.PI / 2)
      .translate(0, 0.349, 0.383)
      .rotateY(a);
    piece(bolt, steel, 1);
    if (i % 2 === 0) {
      piece(new T.TubeGeometry(line, 7, 0.009, 6).rotateY(a), i % 6 ? steel : 0xd39350, 1);
      piece(
        new T.BoxGeometry(0.039, 0.082, 0.027)
          .rotateX(0.41)
          .translate(0, 0.267, 0.305)
          .rotateY(a + 0.214),
        i % 4 ? titanium : 0x4b5363,
        1,
      );
    }
  }
  // Convergent throat, reinforced bell, pale hot liner and a rolled lip.
  turn(
    [
      [0.241, 0.006],
      [0.234, 0.03],
      [0.22, 0.064],
      [0.186, 0.121],
      [0.158, 0.157],
      [0.152, 0.184],
      [0.175, 0.201],
    ],
    0x495368,
  );
  turn(
    [
      [0.148, 0.145],
      [0.177, 0.151],
      [0.179, 0.159],
      [0.151, 0.167],
    ],
    0xb3845a,
  );
  turn(
    [
      [0.214, 0.059],
      [0.225, 0.064],
      [0.224, 0.073],
      [0.212, 0.078],
    ],
    titanium,
  );
  turn(
    [
      [0, 0.184],
      [0.13, 0.17],
      [0.167, 0.114],
      [0.205, 0.055],
      [0.225, 0.006],
    ],
    0x9bb9e8,
    3,
  );
  turn(
    [
      [0.224, 0.01],
      [0.224, 0],
      [0.242, 0],
      [0.248, 0.005],
      [0.246, 0.014],
      [0.234, 0.019],
    ],
    steel,
  );
  // Coolant channels follow the bell taper. They lie proud of its surface.
  for (let i = 0; i < 32; i++) {
    const g = new T.CylinderGeometry(0.0035, 0.0045, 0.15, 4, 1, true)
      .rotateX(-0.505)
      .translate(0, 0.083, 0.203)
      .rotateY((i * tau) / 32);
    piece(g, i % 4 ? 0x6b737d : 0x9b9284, 1);
  }
  const plume = new T.Mesh(
    new T.PlaneGeometry(1.9, 1).translate(0, -0.5, 0),
    new T.ShaderMaterial({
      uniforms: { power, time },
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `
        uniform float time,power;
        varying vec2 body;
        varying float slope, extent;
        void main(){
          vec3 viewer=normalize((vec4(-modelViewMatrix[3].xyz,0.)*modelViewMatrix).xyz);
          vec3 across=normalize(vec3(viewer.z,0.,-viewer.x));
          slope=clamp(viewer.y/max(length(viewer.xz),.04),-1.4,1.4);
          extent=(.22+2.84*power)*(1.+.014*sin(time*6.7)+.007*sin(time*10.7));
          body=vec2(position.x,-position.y*(extent+.31)-.31);
          vec3 point=across*body.x-vec3(0.,body.y,0.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
        }`,
      fragmentShader: `
        uniform float time,power;
        varying vec2 body;
        varying float slope,extent;
        float hash(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float turbulent(vec2 q){
          vec2 i=floor(q),f=fract(q);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                     mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y)-.5;
        }
        void main(){
          float k=clamp(body.y/extent,0.,1.);
          vec2 uv=vec2(body.x*7.,k*4.3-time*2.65);
          float w=turbulent(uv)+.42*turbulent(uv*2.13+.13*time);
          float drift=k*(.033*sin(13.*k-time*7.)+.04*w);
          float x=body.x+drift;
          vec3 radiance=vec3(0.);
          // Integrate along the view ray. The shear layer moves downstream
          // while weak pressure ripples stay anchored to the exit plane.
          for(int i=0;i<8;i++){
            float z=(float(i)-3.5)*.081;
            float d=body.y-z*slope;
            float u=clamp(d/extent,0.,1.);
            float flow=smoothstep(-.038,.027,d)*(1.-smoothstep(.36,1.,u));
            float pressure=cos(14.*d+.14*sin(time*4.1))*exp(-3.6*u);
            float radius2=x*x+z*z;
            float inner=.139*(1.-.72*u)*(.94+.105*pressure+.14*w);
            float outer=.165+.13*u+.09*w*u;
            float core=exp(-radius2/(inner*inner));
            float skirt=exp(-radius2/(outer*outer));
            float edge=exp(-radius2*9.);
            vec3 ions=mix(vec3(.19,.64,1.6),vec3(.91,1.18,1.46),smoothstep(.0,.27,u));
            vec3 afterburn=mix(vec3(.061,.17,.56),vec3(1.17,.32,.042),smoothstep(.01,.42,u));
            radiance+=flow*(ions*core*(1.6+.22*pressure)*exp(-2.15*u)
              +afterburn*skirt*(1.+w*.71)*.68*exp(-2.48*u)
              +edge*afterburn*.052*exp(-2.2*u));
          }
          float coupling=smoothstep(0.,.19,power);
          float falloff=1.-smoothstep(.75,1.,k);
          vec3 light=radiance*(.43+.59*power)*coupling*falloff;
          // An unresolved pulse at the throat supplies the bloom pass.
          light+=vec3(.19,.46,1.)*coupling*exp(-dot(body,body)*32.);
          gl_FragColor=vec4(light,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  plume.frustumCulled = false;
  ship.add(plume);
  return (t, throttle) => {
    plume.visible = throttle > 0.004;
  };
}
