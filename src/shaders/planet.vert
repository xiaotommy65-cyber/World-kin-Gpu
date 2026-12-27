${UNI}${LIFT}
varying vec3 vP,vD;
// 網格只蓋住看得到的那一片，並且永遠朝著鏡頭：position 是圓盤上的位置（xy 方向、z 離中心多遠）。同樣的面數，貼地時密三倍，山才立得起來
void main(){float d=length(uCam);vec3 C=uCam/d,X=normalize(cross(abs(C.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.),C)),Y=cross(C,X);float f=position.z*CAP(d);
 vec3 p=C*cos(f)+(X*position.x+Y*position.y)*sin(f);vec2 u=uvAt(p);float g=dent(u).g;if(p.y>uHeal)g=0.;vD=p;
 float r=1.+lift(u)-g*.05;
 for(int i=0;i<${NW};i++){if(uWB[i].w<=0.)continue;float x=(acos(clamp(dot(p,uWA[i].xyz),-1.,1.))-uWA[i].w)/uWB[i].w;r+=exp(-x*x)*.006*min(length(uWB[i].rgb),2.);}
 vec3 q=p*r;for(int i=0;i<3;i++){if(uBH[i].w<=0.)continue;vec3 d=uBH[i].xyz-q;float l=length(d);q+=d/l*uBH[i].w*.075*exp(-l*l*9.);}
 vP=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}
