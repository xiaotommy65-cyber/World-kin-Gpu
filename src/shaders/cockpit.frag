precision highp float;varying float vM;varying vec3 vO,vV;uniform vec3 uSunV,uSunC;uniform mat3 uE;uniform vec3 uWL_In;uniform float uCh,uTime,uWarn,uLit;varying vec2 vQ;uniform sampler2D t0,t1,t2;uniform float uV[3];${NOISE}${WORLDLIGHT}${FILM}
#ifdef PIKE
uniform vec2 uPl;${PLASMA}
#endif
// 錶面
vec3 dial(int k,vec2 q){vec2 p=q*2.-1.;float r=length(p);vec3 c=pow((k==0?texture2D(t0,q):k==1?texture2D(t1,q):texture2D(t2,q)).rgb,vec3(2.2));float a=atan(p.x,p.y),x=(a/3.14159265+.75)/1.5,on=step(x,uV[k])*step(0.,x)*step(.74,r)*step(r,.86);c+=vec3(1.25,.36,.06)*on;float g=smoothstep(.02,.0,abs(p.y-p.x*.5-.42)-.10)*.035*step(r,.95);return c*1.02+g;}
// 座艙內裝。陽光從窗外斜射進來，窗外星球的顏色染在朝外的面上，儀表的小燈照亮附近
void main(){vec3 n=normalize(cross(dFdx(vV),dFdy(vV))),V=-normalize(vV);if(dot(n,V)<0.)n=-n;float id=floor(vM+.5); // 面罩玻璃的鍍膜：平常看不出來，太陽在畫面外側時，靠近太陽的那一邊才浮出一抹藍到淡金的反光
if(id>11.5){float k=vQ.x,s=max(dot(normalize(vV.xy),uSunV.xy),0.),g=smoothstep(0.,1.,k);s*=s*smoothstep(-.35,.25,-uSunV.z);gl_FragColor=vec4(mix(film(475.,1.),film(600.,1.)*vec3(1.,.8,.65),smoothstep(.75,1.,k)*.7)*uSunC,g*g*.34*s*s);return;}
 if(id>10.5){float k=vQ.x,y=abs(sin(vQ.y*6.2831853*2.));gl_FragColor=vec4(mix(vec3(.08,.34,.86),vec3(2.,.35,.06),uWarn*step(0.,sin(uTime*18.)))*uLit*exp(-pow((k-.62)*5.,2.))*(.25+.75*y*y)*.6,smoothstep(0.,1.,k));return;}if(id>9.5){gl_FragColor=vec4(mix(vec3(.40,.80,1.45),vec3(2.2,.5,.1),uWarn*step(0.,sin(uTime*18.)))*uLit,1.);return;}if(id>6.5){gl_FragColor=vec4(dial(int(id)-7,vQ),1.);return;}
 // 四種料：0 粉體烤漆、1 橡膠墊、2 拉絲金屬、3 橘漆。e 是離這條板子的邊多遠（公尺），px 是一個像素多寬
 float px=length(fwidth(vO))*.7,e=min(vQ.x,vQ.y),lo=vn(vO*vec3(13.,13.,7.)),md=vn(vO*47.),fd=smoothstep(.0024,.0007,px),fi=mix(.5,vn(vO*(id==2.?vec3(38.,240.,240.):vec3(170.))),fd),m=0.,ro,F0=.045,ao=1.,wr=0.,H;vec3 al;
 if(id<.5||id==3.){ // 漆：表面有細細的顆粒，手常碰到的地方磨得比較亮；邊上先露出底漆、再露出金屬
  al=id<.5?mix(vec3(.060,.071,.077),vec3(.082,.094,.099),lo):vec3(.60,.125,.016)*(.8+.3*lo);ro=.50+.20*(md-.5)-.16*smoothstep(.55,.85,lo);H=(fi-.5)*.00013;
  float q=md*.6+fi*.3+lo*.3-.52-e*70.-.4*smoothstep(.02,.005,vQ.x+vQ.y),sf=.06+px*40.;al=mix(al,vec3(.034,.033,.031),smoothstep(-.12-sf,0.,q)*.55);wr=smoothstep(.04-sf,.06+sf,q)*.8;al=mix(al,vec3(.17,.178,.18),wr);F0=mix(F0,.42,wr);ro=mix(ro,.34,wr);}
 else if(id<1.5){al=vec3(.015,.017,.018)*(.75+.5*lo);ro=.74+.12*(md-.5);F0=.035;ao=mix(.25,1.,smoothstep(0.,.007,e));H=(fi-.5)*.00018;}
 else if(id<2.5){al=vec3(.17,.18,.182)*(.80+.40*fi);ro=.32+.18*(lo-.5)+.10*(fi-.5);F0=.46;H=(fi-.5)*.00010;}
 else{al=vec3(.02);ro=.6;H=0.;m=id<4.5?1.:id<5.5?2.:3.;}
 // 把高度與倒角換成法線：板子的邊朝外側彎一點，才會自己接到一道細光
 {vec3 dx=dFdx(vV),dy=dFdy(vV),g1=cross(dy,n),g2=cross(n,dx);float D=dot(dx,g1),k=abs(D)>1e-14?1./D:0.;vec3 bn=(dFdx(H)*g1+dFdy(H)*g2)*k;vec2 q=vQ.x<vQ.y?vec2(dFdx(vQ.x),dFdy(vQ.x)):vec2(dFdx(vQ.y),dFdy(vQ.y));vec3 ge=(q.x*g1+q.y*g2)*k;float bw=.0040+px*1.2;n=normalize(n-bn*fd-ge/max(length(ge),1e-5)*.6*smoothstep(bw,0.,e)*step(e,bw)*min(1.,.0016/px));}
 float d=max(dot(n,uSunV),0.),nv=max(dot(n,V),.02),sh=smoothstep(-.25,.35,uSunV.z*-1.+.25)*.55+.45*smoothstep(.0,.6,n.y),f5=pow(1.-nv,5.);
 vec3 c=al*(uSunC*d*1.9*sh+(worldDiffuse(uE*n)*2.+uWL_In)*ao),h=normalize(uSunV+V);
 {float A=ro*ro,nh=max(dot(n,h),0.),q=nh*nh*(A*A-1.)+1.;c+=uSunC*min(A*A/(q*q)*F0*.5,2.5)*d*sh;c+=worldSpec(uE*reflect(-V,n),ro)*(F0+(1.-F0)*f5*(1.-ro))*ao;} // 陽光的高光；窗外的星球映在漆面與金屬上
 c+=al*vec3(3.4,1.5,.5)*uCh*max(dot(n,normalize(vec3(0.,-.25,-1.)-vO*.3)),0.)*1.6;                 // 開火的火光照進來
 if(m>.5&&m<1.5)c=vec3(1.9,1.2,.55)*(.55+.15*sin(uTime*2.+vO.x*90.))+vec3(2.6,.5,.1)*uWarn*step(0.,sin(uTime*18.)); // 琥珀小燈，被瞄準時閃紅
 if(m>1.5&&m<2.5)c=vec3(.85,1.05,1.)*.75;if(m>2.5)c=vec3(2.6,.62,.10);

#ifdef PIKE
 {float b=vn(vec3(vO.xy*22.,vO.z*16.+uTime*2.4)),f=1.-max(dot(n,V),0.),ht=clamp(uPl.x-1.,0.,2.);if(id==2.)c=plasma(min(.7+ht*.5,1.7))*(.4+.4*b)*uPl.y;c+=(plasma(.12+ht*.3)*f*f*.7+plasma(.8+ht*.45)*smoothstep(.5,.85,b)*.16)*uPl.y*min(uPl.x,1.);}
#endif
 gl_FragColor=vec4(c,1.);}
