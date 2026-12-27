precision highp float;varying vec4 vW;varying vec3 vN,vP,vO;uniform vec3 uSun,uSunC,uAirC;uniform float uLit,uK,uTime;
float h1(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
// 軌道浮塢：深色金屬，恆星照到的邊很亮、背光面幾乎全黑；窗戶一格一格，遠了就化成平均亮度，不會閃
void main(){
 vec3 N=normalize(vN),V=normalize(cameraPosition-vP),U=normalize(vP);
 // 星球擋住恆星時，浮塢也在影子裡
 float b=dot(vP,uSun),q=length(vP-uSun*b),day=b>0.?1.:smoothstep(.992,1.018,q);
 float nd=max(dot(N,uSun),0.),plate=.55+.45*h1(vec3(floor(vW.xy*34.),vW.w));
 vec3 al=vec3(.085,.083,.082)*plate,c=al*uSunC*nd*day*2.4;
 float rim=pow(1.-max(dot(N,V),0.),3.)*pow(max(dot(-V,uSun),0.),3.);c+=uSunC*rim*day*.9;
 c+=al*uAirC*(.10+.30*max(dot(N,-U),0.))*(.25+.75*day);
 // 窗：格子至少三個像素寬，遠了就改用更大的格子，永遠是一顆一顆的燈，不會糊成一片
 if(vW.z>.5){vec2 w=fwidth(vW.xy*vec2(150.,105.));float z=exp2(ceil(log2(max(max(w.x,w.y)*3.2,1.))));vec2 g=vW.xy*vec2(150.,105.)/z,i=floor(g),f=abs(fract(g)-.5);w/=z;
  float r=h1(vec3(i,vW.w+z)),win=smoothstep(.36,.36-w.x-.02,f.x)*smoothstep(.27,.27-w.y-.02,f.y)*step(.66,r);vec3 tint=mix(vec3(1.,.70,.40),vec3(.72,.88,1.),step(.93,r));
  c+=tint*win*uLit*(.25+1.6*fract(r*37.));}
 // 航標：塔尖一盞紅燈，慢慢閃
 float k=length(vO-vec3(-1.36,.79,0.));c+=vec3(3.,.25,.12)*smoothstep(.03,.0,k)*(.25+.75*step(.5,fract(uTime*.6)));
 gl_FragColor=vec4(c,1.)*uK;gl_FragColor.a=1.;}
