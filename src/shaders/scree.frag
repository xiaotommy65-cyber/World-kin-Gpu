precision highp float;uniform vec3 uSun,uSunC;uniform float uK,uRise;
float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
#ifdef DUST
varying vec3 vP;
// 薄霧：沿著視線取三層，每層各自看照不照得到恆星，所以星球的影子會在霧裡切出一道暗邊
void main(){vec3 V=normalize(vP-cameraPosition);float mu=max(dot(V,uSun),0.),s=0.;
 for(int i=0;i<3;i++){vec3 p=cameraPosition+V*(.38+.42*float(i));float b=dot(p,uSun),q=length(p-uSun*b),day=b>0.?1.:smoothstep(.985,1.06,q),w=vn(p*5.+3.),n=vn(p*vec3(7.,13.,7.)+w*2.5)*.55+vn(p*23.+w*3.)*.3+vn(p*61.)*.15;s+=day*smoothstep(.42,.8,n)*(.35+w);}
 float ph=pow(mu,18.)*.42+pow(mu,70.)*.7,edge=smoothstep(.775,.93,mu);
 gl_FragColor=vec4(uSunC*vec3(1.,.93,.84)*s*ph*edge*uK*uRise*.105,1.);}
#else
varying vec3 vP,vO;varying float vS;
// 碎石：背光時是黑色剪影，恆星升起後邊緣亮一圈；越遠越被薄霧蓋淡
void main(){vec3 N=normalize(cross(dFdx(vP),dFdy(vP))),V=normalize(cameraPosition-vP);if(dot(N,V)<0.)N=-N;
 // 坑疤：不然一面一面太整齊，看得出是方塊切的
 vec3 o=vO*3.4+vS*40.;float n0=vn(o)+.5*vn(o*2.7),lod=smoothstep(.05,.0,length(fwidth(vO)));vec3 px=dFdx(vP),py=dFdy(vP),g=cross(py,N)*dFdx(n0)+cross(N,px)*dFdy(n0);N=normalize(abs(dot(px,cross(py,N)))*N-sign(dot(px,cross(py,N)))*g*length(px)/max(length(dFdx(vO)),1e-6)*.16*lod);
 float b=dot(vP,uSun),q=length(vP-uSun*b),day=b>0.?1.:smoothstep(.985,1.05,q),mu=max(dot(-V,uSun),0.),d=length(cameraPosition-vP);
 vec3 al=vec3(.12,.108,.098)*(.6+.4*vS)*(.5+.5*n0),c=al*uSunC*max(dot(N,uSun),0.)*day*.95;
 vec3 T=uSun-V*dot(uSun,V);c+=uSunC*pow(1.-max(dot(N,V),0.),2.)*smoothstep(.15,.95,dot(N,normalize(T+1e-5)))*pow(mu,4.)*day*1.1;
 c=mix(c,uSunC*(pow(mu,14.)*.07+.002)*uRise*day,smoothstep(.5,2.,d)*.75);
 gl_FragColor=vec4(c,1.);}
#endif
