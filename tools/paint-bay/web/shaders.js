// 改裝所的著色器：機甲、場景、漆片共用同一支（look），差別只在 #define。
// 燈都用算的，不用貼圖：光線打到哪面牆、那裡有沒有燈管，當場算出來，所以燈管滑過漆面時反光永遠是利的。
const COMMON = /* glsl */ `
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow;
#define PI 3.14159265
uniform float uTime, uOn, uRoom, uScanY, uScan, uWall, uSceneA, uSceneB, uSceneK, uSunK;
uniform vec3 uCam, uKeyD, uKeyC, uSkyC, uGndC, uWallC, uRing;
uniform vec4 uWarm[6];
uniform sampler3D tN;
float sat(float x){ return clamp(x, 0., 1.); }
// 一次取樣的平滑雜訊；r、g 兩張互不相關
float vn(vec3 p){ vec3 i = floor(p), f = p - i; f = f*f*(3. - 2.*f); return texture(tN, (i + f + .5) / 32.).r; }
float fbm(vec3 p){ return vn(p)*.53 + vn(p*2.03 + 7.1)*.27 + vn(p*4.1 + 3.3)*.14 + vn(p*8.3)*.06; }
// 一排燈管模糊以後的亮度：u 位置、h 半寬、w 模糊半徑（精確的方框平均，不會閃）
float barI(float x, float h){ float f = floor(x); return f*2.*h + clamp(x - f - .5 + h, 0., 2.*h); }
float bars(float x, float h, float w){ w = max(w, .002); return (barI(x + w, h) - barI(x - w, h)) / (2.*w); }
float seg(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
// 燈一排一排亮：uOn 從 0 走到 1，越裡面的越早亮
float lit(float z){ float k = sat((uOn*1.5 - (z + 24.) / 46. ) * 6.); return k * (k < 1. ? step(.35, fract(k*3.7)) * .6 + .1 : 1.); }
const float WX = 13., HY = 27., ZB = -24., ZF = 30.;

/* 牆上的螢幕（也是彈射門外的景色）：0 待機 1 太空逆光 2 熔岩星 3 冰星 */
vec3 view(float s, vec2 p){
  if (s < .5) { float g = smoothstep(16., 0., abs(p.y - 11.)); return vec3(.010, .018, .028) * (.4 + g); }
  if (s < 1.5) {
    vec2 c = vec2(3., -27.); float r = length(p - c), R = 33.; vec3 o = vec3(0.);
    vec2 g = floor(p*2.4); float h = fract(sin(dot(g, vec2(12.9, 78.2)))*43758.5); vec2 q = fract(p*2.4) - .5; float b = fract(h*91.7);
    q -= (vec2(fract(h*37.), fract(h*53.)) - .5)*.7; o += step(.82, h) * smoothstep(.05 + .07*b, .0, length(q)) * (.15 + 1.6*b*b*b) * vec3(.8, .9, 1.) * step(R, r);
    float e = r - R, sun = exp(-dot(p - vec2(-3.4, 5.6), p - vec2(-3.4, 5.6))*.05);
    o += vec3(.05, .28, 1.) * exp(-max(e, 0.)*1.1) * step(0., e) * (.35 + 3.*sun) * 1.4;
    o += vec3(.02, .07, .2) * exp(e*.5) * step(e, 0.) * (.2 + 2.*sun);
    o += vec3(1., 1.05, 1.15) * (smoothstep(1.15, .7, length(p - vec2(-3.4, 5.9)))*9. + sun*.7) * smoothstep(-.3, .3, e);
    return o;
  }
  if (s < 2.5) {
    float y = p.y - 7.5; vec3 o;
    if (y > 0.) { float h = fbm(vec3(p.x*.12 + uTime*.01, p.y*.3, uTime*.02)); o = mix(vec3(1.5, .30, .03), vec3(.10, .015, .006), sat(y*.13)) * (.35 + h); }
    else { float d = 9. / (.6 - y); vec3 q = vec3(p.x*d*.10, d*1.4, 2.);
      float a = abs(vn(q*.9 + vn(q*2.)*.6) - .5), c = smoothstep(.075, .0, a), c2 = smoothstep(.2, 0., a);
      o = vec3(.012, .008, .008) + vec3(2.6, .55, .05)*c*(.7 + .3*sin(uTime*.7 + q.y)) + vec3(.35, .05, .01)*c2; }
    return o;
  }
  vec2 c = vec2(-9., 15.); float r = length(p - c), R = 13.5; vec3 o = vec3(.012, .03, .055) * (1. + p.y*.03);
  float hz = 6. + vn(vec3(p.x*.35, 1., 1.))*2.2 + vn(vec3(p.x*1.3, 4., 1.))*.8;
  if (r < R) { vec3 N = vec3((p - c) / R, sqrt(1. - r*r/R/R)); float l = sat(dot(N, normalize(vec3(.75, .45, .35)))); float k = fbm(N*3.5 + vn(N*7.)); o = mix(vec3(.20, .42, .62), vec3(.75, .9, 1.), smoothstep(.35, .7, k)) * l * 1.1 + .01; }
  o += vec3(.1, .35, .7) * exp(-abs(r - R)*1.6)*.35;
  if (p.y < hz) o = mix(vec3(.10, .22, .34), vec3(.62, .82, 1.), sat((hz - p.y)*.05 + fbm(vec3(p*vec2(.5, 1.2), 3.))*.7)) * .55;
  return o;
}
vec3 scene(vec2 p){ vec3 a = view(uSceneA, p); return uSceneK < .001 ? a : mix(a, view(uSceneB, p), uSceneK); }

// 從 P 往 R 看出去，會看到房間裡的什麼光。ro 越粗，看到的越糊
vec3 env(vec3 P, vec3 R, float ro){
  vec3 iR = 1. / (R + vec3(equal(R, vec3(0.)))*1e-5);
  vec3 a = (vec3(WX, HY, ZF) - P) * iR, b = (vec3(-WX, 0., ZB) - P) * iR, m = max(a, b);
  float t = min(m.x, min(m.y, m.z)), w = ro*ro*t*.9 + .03;
  vec3 H = P + R*t, c = vec3(.011, .014, .019) * uRoom;
  float cool = lit(H.z);
  vec3 L = vec3(.86, .95, 1.1);
  if (t == m.y && R.y > 0.) {            // 天花板：順著走道的長燈
    c += L * 4.6 * bars(H.x / 5.2 + .5, .075, w / 5.2) * seg(abs(H.x), -1., 9.5, w) * (.25 + .75*bars(H.z / 7.5, .44, w / 7.5)) * cool * uRoom;
  } else if (t == m.y) {                 // 地板
    c += mix(vec3(.030, .036, .043), vec3(.05), .2) * uRoom * uOn + uGndC*.5;
  } else if (t == m.x) {                 // 兩側：一根一根的直燈管
    c += L * 6.2 * bars(H.z / 4.6, .060, w / 4.6) * seg(H.y, 2.2, 21., w) * cool * uRoom;
    c += uGndC * .35 * smoothstep(14., 0., H.y);
  } else if (R.z < 0.) {                 // 後牆螢幕
    vec2 q = H.xy; vec3 s = scene(clamp(q, vec2(-9., 0.), vec2(9., 22.)));
    s = mix(s, uWallC, sat(w*.35)); c += s * seg(abs(q.x), -1., 9., w) * seg(q.y, .8, 22., w) * uWall * 2.2;
  } else {                               // 鏡頭這一側：兩片柔光布，照出正面
    c += L * (1.5*seg(abs(H.x), 4.5, 9., w + .8) + .16) * seg(H.y, 4., 24., w + 2.) * lit(4.) * uRoom;
  }
  return c;
}
// 掃描環的四支燈管：最近點、反射
void ringSeg(int i, out vec3 a, out vec3 d, out float l){ float s = i < 2 ? 1. : -1.; if ((i & 1) == 0) { a = vec3(-uRing.x, uScanY, s*uRing.z); d = vec3(1., 0., 0.); l = 2.*uRing.x; } else { a = vec3(s*uRing.x, uScanY, -uRing.z); d = vec3(0., 0., 1.); l = 2.*uRing.z; } }
const vec3 RINGC = vec3(.62, .86, 1.35);
vec3 ringSpec(vec3 P, vec3 R, float ro){
  if (uScan < .01) return vec3(0.); float g = 0.;
  for (int i = 0; i < 4; i++) { vec3 a, d; float l; ringSeg(i, a, d, l);
    vec3 w = P - a; float b = dot(R, d), q = dot(R, w), e = dot(d, w), D = max(1. - b*b, 1e-4);
    float t = max((b*e - q) / D, 0.), s = clamp(e + t*b, 0., l); t = max(dot(a + d*s - P, R), 0.);
    float x = length(P + R*t - a - d*s), r = .17, W = r + ro*ro*t*.8 + .02; g += smoothstep(W*1.6, W*.3, x) * min(r / W * 1.4, 1.) * step(.01, t); }
  return RINGC * 15. * g * uScan;
}
vec3 ringDiff(vec3 P, vec3 n){
  if (uScan < .01) return vec3(0.); float g = 0.;
  for (int i = 0; i < 4; i++) { vec3 a, d; float l; ringSeg(i, a, d, l); vec3 v = a + d*clamp(dot(P - a, d), 0., l) - P; float q = dot(v, v); g += sat(dot(n, v) / sqrt(q)*.9 + .1) / (1.2 + q); }
  return RINGC * 7. * g * uScan;
}
int id0 = 0;
vec3 amb(vec3 P, vec3 n){
  float on = lit(P.z); vec3 c = vec3(0.);
  float up = n.y*.5 + .5, si = abs(n.x);
  c += vec3(.86, .95, 1.1) * (up*up*.34 + si*.17*(.4 + .6*up) + sat(n.z)*.13 + .018)*(id0 > 11 ? .55 : 1.) * on * uRoom;
  c += uSkyC*up + uGndC*pow(1. - up, 1.5) * mix(1., .55, sat(P.y / 20.));
  c += uWallC * uWall * sat(-n.z*.6 + .25) * .55;
  for (int i = 0; i < 6; i++) { vec3 v = uWarm[i].xyz - P; float q = dot(v, v); c += vec3(1., .52, .20) * uWarm[i].w * sat(dot(n, v)/sqrt(q)) / (1. + q*.35) * uOn * (id0 > 11 ? 1. : .3); }
  return c + ringDiff(P, n);
}
`;

const VERT = /* glsl */ `
in vec3 position; in float aB; in vec3 aN, aG; in vec4 aE, aX;
uniform mat4 uB[46], uModel, uVP, uShM; uniform float uMir, uK;
out vec3 vW, vO, vN, vG, vS; out vec4 vE; out float vA; flat out int vM; flat out float vT, vB;
void main(){
  mat4 m = uModel * uB[int(aB + .5)]; vec4 w = m * vec4(position * uK, 1.); mat3 r = mat3(m);
  vW = w.xyz; vO = position * uK; vN = r*aN; vG = r*aG; vE = aE * .5; vA = aX.x; vM = int(aX.y*255. + .5); vT = (aX.z*255. - 128.) / 250.; vB = aB;
  vS = (uShM * w).xyz; w.y *= uMir; gl_Position = uVP * w;
}`;

const FRAG = COMMON + /* glsl */ `
in vec3 vW, vO, vN, vG, vS; in vec4 vE; in float vA; flat in int vM; flat in float vT, vB;
uniform vec4 uC0[4], uP0[4], uC1[4], uP1[4]; uniform vec3 uE0, uE1;
uniform float uMir, uEye, uEm, uLive, uFog, uWet; uniform vec2 uRes; uniform sampler2DShadow tSh; uniform sampler2D tMir;
out vec4 o;
float ggx(float nh, float a){ float a2 = a*a, d = nh*nh*(a2 - 1.) + 1.; return a2 / (PI*d*d); }
float shadow(float nl){
  vec3 s = vS*.5 + .5; if (any(greaterThan(abs(s - .5), vec3(.5)))) return 1.;
  float b = mix(.0035, .0009, nl), h = 0.; for (int i = 0; i < 6; i++) { float a = float(i)*1.0472 + .4, r = (i & 1) == 0 ? .0009 : .0019; h += texture(tSh, vec3(s.xy + vec2(cos(a), sin(a))*r, s.z - b)); } return h / 6.;
}
// 一層漆。fx：0 實色 1 珠光黑 2 拉絲鈦 3 窯變釉
void coat(vec4 C, vec4 K, float st, float lo, float e, float nv, inout vec3 al, inout float ro, inout float met, inout float cc){
  al = C.rgb; ro = K.x; met = K.y; cc = K.z; float fx = K.w;
  if (fx > .5 && fx < 1.5) { float f = vn(vO*2600.); al += vec3(.05, .09, .16) * smoothstep(.72, .95, f) * nv*nv * 1.3; }
  else if (fx > 1.5 && fx < 2.5) { al *= .8 + .4*st; ro += (st - .5)*.14; float t = smoothstep(.0075, .0, e)*(.2 + .8*lo); al = mix(al, al*vec3(1.35, .92, .5), smoothstep(.15, .5, t)); al = mix(al, al*vec3(.42, .72, 1.45), smoothstep(.5, .95, t)); }
  else if (fx > 2.5) {
    float d = fbm(vW*vec3(.40, .16, .40) + 3.) + (vn(vW*vec3(2.6, .5, 2.6))-.5)*.35, th = d + .17 - smoothstep(.0052, .0, e)*.42 + (1. - nv)*.14;
    vec3 rust = vec3(.16, .045, .012), teal = vec3(.012, .15, .16), deep = vec3(.006, .035, .11), ice = vec3(.10, .34, .42);
    al = mix(rust, teal, smoothstep(.18, .42, th)); al = mix(al, deep, smoothstep(.45, .68, th)); al = mix(al, ice, smoothstep(.74, .9, th + vn(vO*420.)*.16)*.8);
  }
}
void main(){
  vec3 V = normalize(uCam - vW), n0 = normalize(vN); int id = vM; id0 = id; if (uMir < 0. && (id == 15 || vW.y < .02)) discard;
#ifdef CHIP
  // 漆片：上面主漆，斜切一刀是副漆，再一條點綴色；四周是磨亮的金屬邊
  vec2 q = vO.xy; vec2 hw = vec2(.0135, .019); vec2 dd = abs(q) - hw + .0035; float sd = length(max(dd, 0.)) + min(max(dd.x, dd.y), 0.) - .0035;
  float hole = length(q - vec2(0., .0155)) - .0016; float cov = sat(.5 - max(sd, -hole) / (length(fwidth(vO))*.7)); if (cov <= 0.) discard;
  float e = min(-sd, hole), cutl = q.y + q.x*.55 + .0062; id = cutl < -.0032 ? 1 : cutl < 0. ? 6 : 0; float el = min(abs(cutl), abs(cutl + .0032));
  float px = length(fwidth(vO))*.7; vec3 n = n0;
#else
  float e = min(min(vE.x, vE.y), min(vE.z, vE.w)), px = length(fwidth(vO))*.7, q9 = max(.0011, px*1.25);
  vec3 n = normalize(mix(n0, normalize(vG), smoothstep(q9, 0., e)*.92*min(1., .0024/px)));
#endif
  if (dot(n0, V) < 0. && id != 15) { if (!gl_FrontFacing || uMir < 0.) n = -n; }
  vec3 dxW = dFdx(vW), dyW = dFdy(vW); float dEx = dFdx(e), dEy = dFdy(e), dOx = max(length(dFdx(vO)), 1e-9);
  bool room = id > 11, metal = id == 5 || id == 9;
  float fog = 1. - exp(-length(uCam - vW)*uFog);

  if (id == 12) { float k = lit(vW.z); o = vec4(vec3(.80, .93, 1.15) * mix(.04, 3.6, k*uRoom), 1.); return; }               // 燈管
  if (id == 13) { o = vec4(vec3(2.6, 1.35, .5) * 1.6 * uOn, 1.); return; }                                            // 工作燈
  if (id == 18) { o = vec4(RINGC * mix(.10, 7., uScan), 1.); return; }                                                  // 掃描環
  if (id == 23) { o = vec4(view(1., vec2(vW.x, vW.y - 40.)*.175 + vec2(-1.5, 9.)) * 1.3, 1.); return; }
  if (id == 20) { o = vec4(vec3(.30, .62, 1.3) * 1.5 * uOn * (.5 + .5*uRoom), 1.); return; }                                            // 轉台的細光
  if (id == 14) {                                                                                                      // 螢幕
    vec2 p = vW.xy; vec3 c = scene(p) * uWall; vec2 g = abs(fract(p / vec2(3., 2.75)) - .5); float s = smoothstep(.5, .5 - max(.006, fwidth(p.x)*.4), max(g.x, g.y));
    c *= mix(.72, 1., s); c += env(vW, reflect(-V, n0), .32)*.05; o = vec4(mix(c, vec3(.010, .014, .020)*uOn*uRoom, fog*.5), 1.); return; }

  float lo = vn(vO*15. + vB*3.7), gr = vn(vO*46. + vB*5.), fi = vn(vO*210. + vB);
  float st = vn(vO*(metal ? vec3(190., 26., 190.) : vec3(120., 12., 120.)) + vB);
  vec3 al; float ro, met, cc = 0., ln = 0., ao = mix(.16, 1., vA*vA*.35 + vA*.65), nv0 = sat(dot(n, V)), wet = 0., strip = 0.;
  vec3 em = vec3(0.);

  if (!room && !metal) {
    int s = id == 1 ? 1 : id == 6 ? 2 : id == 10 ? 3 : 0;
#ifdef CHIP
    coat(uC1[s], uP1[s], st, lo, el, nv0, al, ro, met, cc); ln = smoothstep(px*1.2, 0., abs(el) - .0001)*.5;
    float rim = smoothstep(.0009, .0004, e); al = mix(al, vec3(.5), rim); met = mix(met, 1., rim); cc *= 1. - rim; ro = mix(ro, .6, rim);
#else
    float rag = (lo - .5)*.55 + (gr - .5)*.35 + (fi - .5)*.12, d = vW.y - uScanY + rag, k = smoothstep(-.05, .05, d)*uLive;
    if (k > .5) coat(uC1[s], uP1[s], st, lo, e, nv0, al, ro, met, cc); else coat(uC0[s], uP0[s], st, lo, e, nv0, al, ro, met, cc);
    // 光帶前面一小段：舊漆先被剝成灰底；光帶後面：漆還是濕的，慢慢收乾
    strip = uScan * uLive * (1. - k) * smoothstep(-2.3, -.5, d); al = mix(al, vec3(.17, .175, .18)*(.85 + .3*gr), strip); ro = mix(ro, .62, strip); cc *= 1. - strip; met *= 1. - strip;
    wet = uWet * k * exp(-max(d, 0.)*.16); ro = mix(ro, .24, wet*.7); cc = mix(cc, 1., wet);
    em += RINGC * 3.4 * uScan * uLive * smoothstep(.16, .0, abs(d)) * (.35 + .65*fi);
    float dt = smoothstep(.42, .8, st*.55 + lo*.55)*(1.25 - vA*.75);
    al *= (1. + vT*.37)*(.93 + gr*.11)*mix(vec3(1.), vec3(.66, .64, .61), dt*.42*(1. - wet));
    ln = (1. - smoothstep(0., px*1.1, abs(e - .0044) - .00014))*(1. - smoothstep(.0008, .0022, px))*min(1., .00055/px + .2)*smoothstep(-.12, 0., vT*2.86);
    // 邊緣磨出一點底鋼（改裝所裡是剛保養過的，比出勤時少）
    float wr = smoothstep(0., .1, gr*.62 + fi*.55 - .56 - e*260.) * smoothstep(.0022, .0007, px)*.55*(1. - wet)*(1. - strip);
    al = mix(al, vec3(.36), wr); met = mix(met, 1., wr); ro = mix(ro, .32, wr); cc *= 1. - wr; ro += (gr - .5)*.08;
#endif
  } else if (id == 5) { al = vec3(.17, .18, .20)*(.74 + st*.5)*(1. + vT*.7); ro = .40 + (lo - .5)*.16; met = 1.; ln = .0; }
  else if (id == 9) { al = vec3(.62, .63, .65)*(.88 + st*.22); ro = .2 + gr*lo*.16; met = 1.; }
  else if (id == 15) { al = vec3(.030, .033, .037); ro = .3; met = 0.; }                          // 地板
  else if (id == 16) { al = vec3(.055, .065, .08); ro = .7; met = 0.; }                          // 人：工作服
  else if (id == 17) { al = vec3(.060, .067, .075)*(.8 + .4*gr)*(1. + vT*.6); ro = .46 + (lo - .5)*.2; met = 0.; cc = .25; ln = (1. - smoothstep(0., px*1.1, abs(e - .0052) - .00018))*(1. - smoothstep(.0008, .003, px))*.7; }
  else if (id == 19) { al = mix(vec3(.55, .10, .012), vec3(.02), step(.5, fract((vO.x + vO.y + vO.z)*46.)))*(.75 + .4*gr); ro = .5; met = 0.; }
  else if (id == 21) { al = vec3(.6, .17, .02); ro = .8; met = 0.; }                             // 人：反光背心
  else { al = vec3(.018, .021, .026)*(.8 + .4*gr); ro = .5; met = .3; }                          // 22 深色牆

#ifndef CHIP
  // 接縫與拉絲的凹凸
  { float sg = clamp((e - .0044)/.00016, -1., 1.)*ln*.5*smoothstep(.0004, .00014, px);
    float H = metal ? (gr - .5)*.00006 + (st - .5)*.00008 : 0., k = length(dxW)/dOx, hf = smoothstep(.0011, .0003, px)*(1. - wet*.6);
    vec3 ca = cross(dyW, n), cb = cross(n, dxW); float det = dot(dxW, ca);
    n = normalize(abs(det)*n - sign(det)*k*(ca*(dFdx(H)*hf + dEx*sg) + cb*(dFdy(H)*hf + dEy*sg)) + n*1e-12); }
#endif
  al *= 1. - ln*.6; ao *= 1. - ln*.5;

  { float q = dot(n, V); if (q < .04) n = normalize(n + V*(.04 - q)); }
  float nv = max(dot(n, V), .02), nl = max(dot(n, uKeyD), 0.); vec3 dn = dFdx(n), dm = dFdy(n);
  float va = min((dot(dn, dn) + dot(dm, dm))*.25, .12), a = sqrt(sat(ro*ro*ro*ro + va)), rr = sqrt(a);
  vec3 h = normalize(uKeyD + V), R = reflect(-V, n), f0 = mix(vec3(.04), al, met); float nh = max(dot(n, h), 0.), f5 = pow(1. - max(nv, .1), 5.);
  vec3 F = f0 + (max(vec3(1. - rr), f0) - f0)*f5;

#ifdef FLOOR
  if (id == 15) {
    vec2 p = vW.xz; float r = length(p), aa = fwidth(r)*.8 + .01, aX = fwidth(p.x)*.8 + .01;
    float lane = smoothstep(aX, -aX, abs(abs(p.x) - 4.2) - .11)*step(8.6, r), arc = smoothstep(aa, -aa, abs(r - 8.3) - .10);
    float ticks = smoothstep(.02, -.02, abs(fract(atan(p.y, p.x)*36./PI) - .5) - .06)*smoothstep(aa, -aa, abs(r - 7.85) - .16);
    float wn = vn(vec3(p*.35, 2.)), sc = vn(vec3(p*vec2(6., .7), 1.)), pt = max(max(lane, arc), ticks*.7)*smoothstep(.22, .5, vn(vec3(p*2.2, 5.))*.6 + wn*.6);
    vec2 J = abs(fract(p/6. + .5) - .5)*6.; float jt = smoothstep(.05, .0, min(J.x, J.y) - .015);
    al = mix(al*(.7 + .6*wn), vec3(.34, .37, .40), pt*.75)*(1. - jt*.7); ro = .16 + .30*wn + .12*sc;
    vec2 uv = gl_FragCoord.xy / uRes; float lod = 1. + ro*6.; vec2 jg = (vec2(vn(vec3(p*9., 1.)), vn(vec3(p*9., 9.))) - .5)*.006;
    vec3 m = textureLod(tMir, uv + jg, lod).rgb*.6 + textureLod(tMir, uv - jg*1.7, lod + 1.2).rgb*.4; float fr = .05 + .75*pow(1. - sat(V.y), 4.);
    float occ = 1. - .72*exp(-max(r - 5.7, 0.)*.9)*step(5.6, r); float sh = shadow(1.);
    vec3 c = al*(amb(vW, vec3(0., 1., 0.))*occ + uKeyC*nl*sh*.9) + m*fr*(1. - pt*.4); o = vec4(mix(c, vec3(.014, .020, .029)*uRoom*uOn + uWallC*.02*uWall, fog), 1.); return;
  }
#endif

  float sh = nl > 0. ? shadow(nl) : 0., cl = mix(pow(max(ao, .01), 1.25), 1., wet*.25);
  // 貼牆的燈管把旁邊的牆照亮
  vec3 D = amb(vW, n);
  if (room) { float z = (fract(vW.z/4.6) - .5)*4.6, g = smoothstep(7., 13., abs(vW.x))/(1. + z*z*1.1)*seg(vW.y, 1., 22., 2.); D += vec3(.5, .58, .7)*g*1.3*lit(vW.z)*uRoom; }
  vec3 c = al*(1. - met)*(D*cl + uKeyC*nl*sh);
  float vis = .25/(mix(nl*nv, .5*(nl + nv)*.5, a) + .02);
  c += uKeyC*min(F*ggx(nh, max(a, .03))*vis*nl*sh, vec3(9.));
  vec3 E = env(vW, R, rr) + uSkyC*.5*sat(R.y*.5 + .5); c += (E + ringSpec(vW, R, rr))*F*mix(.25, 1., cl)*(met > .5 ? 1. : 1.);
  if (cc > .01) { float fc = (.045 + .9*f5)*cc*(1. - .35*f5), rc = mix(.11, .05, wet); vec3 K = env(vW, R, rc) + ringSpec(vW, R, rc); c = c*(1. - fc*.6) + K*fc*mix(.3, 1., cl) + uKeyC*min(ggx(nh, .05)*.25*nl*sh, 14.)*fc; }
  c += al*wet*.0;
#ifndef CHIP
  float kk = smoothstep(-.05, .05, vW.y - uScanY)*uLive; vec3 eC = mix(uE0, uE1, kk); float core = smoothstep(0., max(.0022, px), e);
  if (id == 2) c = eC*mix(.35, 1., core)*(.5 + .14*sin(uTime*2. + vO.z*60.))*uEm;
  if (id == 7) c = eC*mix(.35, 1.2, core)*uEye + E*.05;
  if (id == 3) c = c*.25 + vec3(.7, 1.5, 1.9)*(.02 + uEm*.03)*nv;
#endif
  c += em; c = min(c, vec3(30.));
  o = vec4(mix(c, vec3(.012, .018, .027)*uRoom*uOn + uWallC*.02*uWall, fog), 1.);
#ifdef CHIP
  o.a = cov;
#endif
}`;

const SHV = `precision highp float; in vec3 position; in float aB; uniform mat4 uB[46], uModel, uShM; uniform float uK; void main(){ gl_Position = uShM * uModel * uB[int(aB + .5)] * vec4(position*uK, 1.); }`;
const SHF = `precision highp float; out vec4 o; void main(){ o = vec4(1.); }`;

const QUAD = `in vec3 position; out vec2 v; void main(){ v = position.xy*.5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const DOWN = `precision highp float; in vec2 v; uniform sampler2D t; uniform vec2 uT; uniform float uFirst; out vec4 o;
vec3 s(vec2 d){ vec3 c = min(texture(t, v + d*uT).rgb, vec3(24.)); return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b))*.12) : c; }
void main(){ o = vec4((s(vec2(0.))*4. + s(vec2(1.)) + s(vec2(-1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)))/8., 1.); }`;
const UP = `precision highp float; in vec2 v; uniform sampler2D t, tB; uniform vec2 uT; out vec4 o;
void main(){ vec3 c = vec3(0.); for (int i = 0; i < 8; i++) { float a = float(i)*.7854; vec2 d = vec2(cos(a), sin(a))*((i & 1) == 0 ? 1.7 : 1.2); c += texture(t, v + d*uT).rgb; } o = vec4(c/8.*.78 + texture(tB, v).rgb*.55, 1.); }`;
const FINAL = `precision highp float; in vec2 v; uniform sampler2D t, tB; uniform float uTime, uFlash, uDim, uGlow; uniform vec2 uRes; out vec4 o;
vec3 agx(vec3 c){ c = mat3(.842479, .0423282, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143)*c; c = clamp((log2(max(c, 1e-10)) + 12.47393)/16.5, 0., 1.);
  vec3 x2 = c*c, x4 = x2*x2; c = 15.5*x4*x2 - 40.14*x4*c + 31.96*x4 - 6.868*x2*c + .4298*x2 + .1191*c - .00232;
  float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c, 0.), vec3(1.5)); l = dot(c, vec3(.2126, .7152, .0722)); c = l + (c - l)*1.35;
  return mat3(1.196879, -.0528969, -.0529716, -.0980209, 1.151903, -.0980435, -.0990297, -.0989612, 1.151074)*c; }
void main(){ vec2 q = (v - .5)*vec2(min(uRes.x/uRes.y, 1.), min(uRes.y/uRes.x, 1.)); vec3 c = texture(t, v).rgb + texture(tB, v).rgb*uGlow; c *= (1. - dot(q, q)*1.1)*uDim; c += uFlash; c = agx(c*1.5);
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime)*61., vec2(12.9898, 78.233)))*43758.5453); o = vec4(clamp(c, 0., 1.) + (g - .5)*.014, 1.); }`;
// 介面後面壓暗，字才讀得到；畫在漆片之前，漆片不受影響
const SHADE = `precision highp float; in vec2 v; uniform float uTall, uDeck; out vec4 o; void main(){ o = vec4(vec3(1. - min(uDeck*(uTall > .5 ? smoothstep(.44, .12, v.y)*.66 : smoothstep(.50, .62, v.x)*.975), .985)), 1.); }`;
const PV = `precision highp float; in vec3 position; in vec4 aC; in float aS; uniform mat4 uVP; uniform vec3 uCam; uniform float uPx; out vec4 vC; void main(){ gl_Position = uVP*vec4(position, 1.); gl_PointSize = min(aS*uPx/gl_Position.w, 420.); vC = aC; }`;
const PF = `precision highp float; in vec4 vC; out vec4 o; void main(){ vec2 p = gl_PointCoord*2. - 1.; float d = dot(p, p); if (d > 1.) discard; float a = (1. - d)*(1. - d)*vC.a; o = vec4(vC.rgb*a, a*.55); }`;
export { VERT, FRAG, SHV, SHF, QUAD, DOWN, UP, FINAL, SHADE, PV, PF };
