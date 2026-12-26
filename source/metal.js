import * as T from 'three';

// A satin champagne face and polished bevel share the same reflected horizon.
// The brushed grain follows the actual mesh, even as it passes the camera.
export function brass() {
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { time: clock },
    vertexShader: `
      varying vec3 eye,n,p;
      varying float front;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=-mv.xyz;
        n=normalMatrix*normal;
        p=position;
        front=abs(normal.z);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 eye,n,p;
      varying float front;
      float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float strip(float x,float w){return exp(-abs(x)*w);}
      void main(){
        vec3 N=normalize(n),V=normalize(eye),R=reflect(-V,N);
        float v=max(0.,dot(N,V));
        float hair=hash(floor(p.xy*vec2(.24,4.)));
        float grain=hash(floor(p.xy*5.));
        float y=p.y*.01+.5;
        float h=R.y-.17*R.x;
        float sweep=R.x+R.y*.53+.19*sin(.64*time);
        vec3 gold=vec3(1.,.65,.285), sun=vec3(1.,.83,.59);
        vec3 dark=vec3(.075,.029,.011);
        vec3 shell=dark+gold*(.58*smoothstep(-.34,.57,h)+.09);
        shell+=gold*strip(h+.39,13.)*.71+sun*strip(h-.61,17.)*1.75;
        shell+=vec3(.18,.37,.66)*strip(h+.66,12.)*.86;
        shell+=sun*pow(max(0.,dot(R,normalize(vec3(-.6,.5,.7)))),75.)*2.7;
        shell+=gold*(.46*pow(1.-v,3.)+strip(h+.265,31.)*.28);
        vec3 plate=mix(vec3(.43,.205,.082),vec3(.966,.718,.404),smoothstep(-.08,1.,y));
        plate+=sun*(.58*strip(sweep+.2,8.)+.17*strip(sweep-.44,8.));
        plate+=vec3(.2,.27,.43)*strip(h+.14,21.)*.61;
        plate+=gold*.39*strip(h-.044,34.);
        plate+=vec3(.55,.345,.151)*strip(y-.012,36.);
        float edge=1.-smoothstep(.965,.9999,front);
        vec3 c=mix(plate,shell,edge);
        c*=.934+.077*hair+.055*grain;
        c+=sun*1.33*strip(h-.34,32.)*edge;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  return { material, clock };
}
