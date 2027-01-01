precision highp float;varying vec2 vUv;uniform vec3 uX,uY,uD,uS,uCa,uCb;uniform float uF;${NOISE}
// 最近的一座超新星殘骸，單獨烤一張：天空底圖一格三分之一度，細絲畫不出來，會糊成紅藍棉花。
// 從飛船看過去是一顆空心的殼：迎著視線的邊緣最厚所以最亮；絲是被往外扯長的氣體，近的一面與遠的一面各一層
vec3 v3(vec3 p){return vec3(vn(p),vn(p.zxy+17.3),vn(p.yzx+41.7))-.5;}
float line(vec3 q,float w,float k){return pow(max(1.-abs(fbm(q,6)-.5)*w,0.),k);}
vec3 face(vec3 h,float rim){vec3 q=h*uF+uS,w=v3(q*.8),v=v3(q*2.1+w*2.2),u=v3(q*6.5+v*3.);
 float pat=smoothstep(-.20,.24,w.z+v.x*.35),gap=smoothstep(-.06,.26,w.x+v.y*.55),gp=smoothstep(.0,.24,w.y+v.z*.5);
 float a=line(q*2.2+w*2.6+v*1.1+u*.30,30.,1.6),b=line(q*3.1+v*2.1+w+u*.36+30.,26.,1.6),c=line(q*6.2+v*3.2+u*.9+60.,16.,2.);
 float k=.10+1.25*rim;
 return (mix(uCb,vec3(.8,.92,1.),.55)*a*gap*1.5+uCa*vec3(.72,1.05,1.15)*b*gp*.95+mix(uCa*vec3(.5,.8,.9),uCb,pat)*c*(gap+gp)*.35)*k+uCb*vec3(.5,.62,.9)*(.006+.05*rim)*(.2+gap);}
void main(){vec2 p=(vUv*2.-1.)*1.06;float r=length(p);vec3 c=vec3(0.);
 {vec3 s=vec3(p/max(r,.01),0.)*1.9+uS,t=vec3(p,0.)*7.+uS;r*=1.02+(fbm(s,3)-.5)*.34+(fbm(t,4)-.5)*.14;} // 外緣被吹得不圓、參差不齊
 if(r<1.){float z=sqrt(1.-r*r),rim=smoothstep(.42,.90,r)*smoothstep(1.,.86,r);vec3 a=uX*p.x+uY*p.y;c=face(a-uD*z,rim)+face(a+uD*z,rim)*.5;c*=smoothstep(1.,.9,r);}
 gl_FragColor=vec4(sqrt(c/(1.+c*.5)),1.);}
