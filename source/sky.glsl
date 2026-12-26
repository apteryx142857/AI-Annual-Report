// All angular distances are relative to the viewport height.
uniform sampler2D stars,day,lamps,clouds,moon;
uniform vec2 screen,pan;
uniform vec3 body,satellite;
uniform float time,launch,palette,spin,flare,bank;
const float PI=3.14159265;
float noise2(vec2 p){return texture2D(stars,p/256.).x;}
float fb(vec2 p){
 mat2 m=mat2(1.71,1.23,-1.23,1.71);
 return .46*noise2(p)+.26*noise2(m*p)+.15*noise2(m*m*p)+.081*noise2(m*m*m*p)+.045*noise2(m*m*m*m*p);
}
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec3 field(vec2 p,float scale,float density){
  vec2 a=p*scale, st=fract(a)-.5;
  float id=hash(floor(a));
  st+=.74*(vec2(hash(floor(a)+89.),hash(floor(a)-23.))-.5);
  float lum=exp(-dot(st,st)*scale*4.15);
  float halo=.072*exp(-length(st)*13.);
  return (lum+halo)*step(density,id)*(.84+.16*sin(id*842.+time*.82))*mix(vec3(.7,.87,1.),vec3(1.,.75,.5),smoothstep(.64,.95,fract(id*987.)));
}
vec3 sky(vec2 a){
 float z=sin(a.x*2.2+spin*.15)*.176+.26*a.x+.05;
 vec2 q=a*3.97;
 float gas=fb(q*.63+fb(q+21.)*2.1);
 float dust=fb(q*3.7+gas*3.47);
 float lane=a.y-z+(gas-.51)*.61;
 float haze=exp(-abs(lane)*6.2);
 vec3 tint=mix(vec3(.094,.275,.51),vec3(.43,.19,.37),palette);
 vec3 c=vec3(.009,.023,.07)+vec3(.012,.04,.078)*gas+tint*(.32+gas)*haze*(.24+dust)*.72;
 c+=vec3(.44,.38,.27)*haze*smoothstep(.57,.83,dust+gas*.19);
 c*=.62+.44*gas;
 c+=field(a,69.,.942)*.92+field(a,125.,.947)*.63+field(a,28.,.96)*1.5;
 c+=smoothstep(.79,1.,hash(floor(a*757.)))*(.025+.25*haze)*gas;
 return c;
}
vec2 mapping(vec3 n){
 vec3 a=vec3(n.x,n.y*.61-n.z*.7924,n.y*.7924+n.z*.61);
 return vec2(.5+atan(a.x,a.z)/(2.*PI)+.264+time*.00089+spin*.006,.5+asin(clamp(a.y,-1.,1.))/PI);
}
vec3 rock(vec2 xy){
 vec3 n=vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
 vec2 uv=mapping(n);
 float m=texture2D(moon,uv).r;
 vec3 L=normalize(vec3(-1.,.5,-.28+.32*sin(spin)));
 vec2 gradient=vec2(m-texture2D(moon,uv+vec2(.001,0)).r,m-texture2D(moon,uv+vec2(0,.002)).r);
 float illuminance=max(dot(n,L)+dot(gradient,L.xy)*.33,0.);
 return vec3(.028,.046,.084)+vec3(1.,.91,.76)*pow(m,.79)*sqrt(illuminance)+vec3(.13,.15,.21)*pow(1.-n.z,4.);
}
vec3 earth(vec2 xy,float light,float warmth){
 vec3 N=vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
 vec3 L=normalize(vec3(-.42,.85,-1.35+flare*.31));
 float incidence=dot(N,L);
 float dayMix=smoothstep(-.18,.41,incidence);
 vec2 uv=mapping(N);
 vec3 land=texture2D(day,uv).rgb;
 float city=texture2D(lamps,uv).r;
 vec2 cloudUV=uv+vec2(.09+.00045*time,.001*sin(time*.021));
 // The cloud shell sits above the surface. At the limb its horizon
 // is noticeably higher and the cloud shadows fall away from the sun.
 cloudUV+=N.xy*.00072/max(.17,N.z);
 vec2 cell=cloudUV*770.;
 vec2 warp=vec2(noise2(cell*.19+time*.021),noise2(cell*.13+71.));
 float detail=fb(cell*3.8+4.2*warp+time*.038);
 float powder=fb(cell+warp*2.6);
 float cloud=texture2D(clouds,cloudUV+.0039*(warp-.5)).a;
 float penumbra=texture2D(clouds,cloudUV+L.xy*.0042).a;
 float mask=cloud+.54*(powder-.47)+.53*(detail-.5);
 float density=smoothstep(.019,.74,mask+.045);
 vec3 shade=vec3(.006,.026,.064)+.105*land;
 vec3 sea=land*vec3(.51,.87,1.27)+vec3(.014,.088,.181);
 sea*=1.-.72*penumbra;
 vec3 c=mix(shade,sea,dayMix);
 float lights=pow(city,.69)*(1.-dayMix*.9)*(1.-.68*density);
 float district=noise2(uv*7200.);
 c+=vec3(1.,.615,.257)*lights*(.81+district*2.5+step(.73,district)*1.26);
 vec3 vapor=vec3(.12,.21,.36)*(.53+2.27*dayMix)+vec3(.66,.58,.49)*dayMix*detail;
 vapor+=vec3(.74,.46,.22)*warmth*dayMix;
 vapor*=.65+.72*detail+.22*(cloud-penumbra);
 c=mix(c,vapor,density);
 c+=vec3(.018,.132,.298)*exp(-N.z*3.5);
 c+=vec3(.68,.4,.21)*light*pow(1.-N.z,4.);
 return c;
}
void main(){
 vec2 frag=(gl_FragCoord.xy-.5*screen)/screen.y;
 vec2 p=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*frag+pan;
 float radius=body.z;
 vec2 rel=p-body.xy;
 float dist=length(rel)-radius;
 float scale=clamp(radius,.34,1.27);
 float air=dist/scale;
 float sunX=body.x-min(radius*.49,.252*min(1.42,screen.x/screen.y));
 float sunY=body.y+sqrt(max(.0,radius*radius-pow(abs(sunX-body.x),2.)))+.006+.008*sin(.18*time);
 vec2 diff=p-vec2(sunX,sunY);
 float sunD=length(diff);
 float warmth=flare*exp(-abs(diff.x)*6.6);
 float light=flare*exp(-sunD*4.3);
 vec3 rim=mix(vec3(.086,.47,1.),vec3(1.,.52,.18),min(1.,warmth*.96));
 vec3 c;
 if(dist<0.){
   c=earth(rel/radius,light,warmth);
 } else {
   vec2 a=p+vec2(spin*.093,sin(time*.071)*.012+spin*.108);
   float m=length(p-satellite.xy)-satellite.z;
   if(m<0.) c=rock((p-satellite.xy)/satellite.z);
   else {
     c=sky(a);
     c+=vec3(.3,.36,.51)*exp(-m*92.)*.26;
   }
   c+=rim*(.44*exp(-air*46.)+.085*exp(-air*9.));
 }
 // Three different scattering distances at the limb. The far glow is
 // modulated by high-altitude haze, and the night side stays dark.
 float h=abs(air);
 float limb=exp(-h*158.);
 c+=rim*(.77*limb+.26*exp(-h*72.));
 c+=mix(vec3(.54,.83,1.),vec3(1.,.97,.67),warmth)*.71*exp(-h*475.);
 // Faint auroral curtains on the unlit arc. Each layer moves at its
 // own rate around the limb and is attenuated by the solar glare.
 if(air>-.015 && air<.14){
    float v=atan(rel.x,rel.y), a=v*radius;
    float gate=smoothstep(-.015,.004,air)*(1.-smoothstep(.012,.114,air));
    float wave=noise2(vec2(a*13.+time*.13,1.));
    float band=air-(.003+.029*wave+.01*sin(12.*a-time*.53));
    float ray=noise2(vec2(a*230.+band*9.+time*.83,2.2));
    float curtain=exp(-abs(band)*57.)*(.43+.57*ray)*gate*max(0.,1.-light*2.);
    c+=mix(vec3(.054,.31,.23),vec3(.24,.05,.29),smoothstep(.005,.049,band))*curtain*(.32+wave);
 }
 float occult=mix(.1,1.,smoothstep(-.033,.001,air));
 float azimuth=atan(diff.y,diff.x);
 float shafts=noise2(vec2(51.3*azimuth+time*.12,3.3));
 shafts=.4*shafts+.6*noise2(vec2(11.4*azimuth+time*.08,8.));
 c+=vec3(1.,.49,.195)*light*(.18+(.48+.56*shafts)*exp(-sunD*7.))*occult;
 c+=vec3(1.,.81,.47)*light*exp(-sunD*26.)*occult;
 c+=vec3(1.,.84,.55)*light*exp(-abs(diff.y+diff.x*.09)*365.)*.47;
 c+=vec3(1.,.93,.84)*flare*min(2.35,.000122/max(.00001,sunD*sunD))*occult;
 c+=vec3(.031,.052,.091)*launch;
 c+=.012*(hash(gl_FragCoord.xy)-.5);
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.14)),1.);
}
