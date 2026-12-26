// Camera-space sunlight, atmosphere and dark sky shared by the whole vehicle.
uniform sampler2D decal;
uniform float power,time;
varying vec3 N,V,p;
varying vec4 paint;
float hash(vec2 q){
  vec3 v=fract(vec3(q.xyx)*vec3(.1031,.103,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float seam(float dist,float w){
  float aa=max(.0004,fwidth(dist)*.63);
  return 1.-smoothstep(max(0.,w-aa),w+aa,abs(dist));
}
void main(){
  vec3 n=normalize(N),v=normalize(V),r=reflect(-v,n);
  vec3 l=normalize(vec3(-.83,.59,.56));
  vec3 sun=vec3(1.,.876,.723);
  float kind=floor(paint.w+.5);
  float a=abs(p.x),h=p.y;
  float lambert=max(0.,dot(n,l)),e=clamp(dot(n,v),0.,1.);
  float fresnel=pow(1.-e,3.6);
  float ao=1.,metal=0.,gloss=.15;
  vec3 albedo=paint.rgb;
  vec2 coord=vec2(atan(p.x,p.z)/6.2831853+.5,h/3.75);
  vec2 cells=p.xy;
  bool dark=kind==4.;
  if(kind==5.){
    albedo=texture2D(decal,coord).rgb;
    cells=coord*vec2(2.5,3.75);
    dark=h<.67||p.z<-.02;
    ao*=1.-.46*exp(-9.*abs(a-.39))*(1.-smoothstep(1.15,1.82,h));
    ao*=1.-.31*exp(-16.*abs(h+.19*pow(abs(coord.x-.5)*6.283,1.48)-2.69));
  }
  if(kind==6.){
    // Raised heat resistant leading edges and inset control surfaces.
    float le=max(2.41-a*1.71,2.117-a*1.227);
    float f=h-.526+.06*a;
    float edge=le-h;
    dark=p.z<-.047||edge<.078||f<-.05;
    if(a>.961||abs(a-.885)<.018) albedo=vec3(.79,.036,.011);
    if(dark)albedo=vec3(.021,.03,.047);
    albedo*=1.-.57*max(max(seam(f,.005),seam(a-.719,.004)),seam(edge-.125,.004));
    ao*=smoothstep(.347,.72,a)*.56+.44;
  }
  if(kind==0.){
    if(a>.39&&h<1.62&&p.z<.26){
      if(h<.49||abs(h-.69)<.014)albedo=vec3(.024,.029,.047);
      if(h>.506&&h<.631)albedo=vec3(.72,.028,.008);
      albedo*=1.-.38*max(seam(h-1.17,.005),seam(h-1.435,.005));
      ao*=.56+.44*smoothstep(.353,.54,a);
    }
    if(p.z>.27&&a>.395&&h<1.42){
      albedo*=1.-.55*seam(h-.764,.005);
      if(p.z>.543)albedo=vec3(.96,.92,.84);
      if(p.z>.593)albedo=vec3(.018,.027,.039);
      ao*=smoothstep(.24,.41,p.z)*.52+.48;
    }
  }
  if(kind==1.) {metal=1.;gloss=.9;}
  vec2 q=cells*(dark?vec2(18.,18.):vec2(5.,3.1));
  vec2 cell=fract(q);
  float visible=1.-smoothstep(.24,1.,length(fwidth(q)));
  float line=min(min(cell.x,1.-cell.x),min(cell.y,1.-cell.y));
  float panel=hash(floor(q));
  albedo*=1.+((panel-.5)*(dark?.57:.106)-(1.-smoothstep(.005,.04,line))*(dark?.56:.11))*visible;
  float fleck=hash(floor(cells*440.))-.5;
  albedo*=1.+.12*fleck*(1.-smoothstep(.001,.007,length(fwidth(cells))));
  vec3 reflection=mix(vec3(.014,.035,.063),vec3(.18,.42,.74),1.-smoothstep(-.54,.07,r.y));
  reflection+=vec3(.74,.876,1.)*exp(-14.*abs(r.y+.235-.155*r.x));
  reflection+=vec3(.66,.85,1.)*exp(-19.*abs(r.x+.74))*.34;
  float spec=max(dot(n,normalize(l+v)),0.);
  vec3 irradiance=vec3(.075,.123,.204)+1.32*sun*lambert+
    vec3(.084,.194,.395)*max(0.,dot(n,normalize(vec3(.4,-1.,-.4))));
  vec3 color=albedo*irradiance*ao*(1.-.59*metal);
  color+=sun*(pow(spec,44.)*.42+pow(spec,164.)*2.5)*gloss*ao;
  color+=reflection*(.033+metal*.75+.49*fresnel)*ao;
  if(kind==2.){
    color=albedo*.31+reflection*(.27+.5*fresnel)+sun*pow(spec,125.)*2.8;
    color+=vec3(.08,.28,.49)*smoothstep(2.73,3.06,h)*(.69+.31*sin(p.x*20.));
  }
  if(kind==3.)color+=vec3(1.,.26,.04)*(.3+power*1.8);
  float engine=exp(-5.6*max(0.,h))*power*(1.+.083*sin(time*39.));
  color+=vec3(1.,.239,.052)*engine*(.53+max(0.,-n.y));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
