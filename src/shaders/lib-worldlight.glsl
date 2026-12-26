// 全場共用的光（光學互鎖引擎）：一份底光加三團柔光，數值由 sim/light.ts 每幀算好放進 uWL_*。不讀任何貼圖
// 係數由物理積分擬合而來，不要手動調；要調亮暗請調使用它的著色器
uniform vec4 uWL_SH[7];
uniform vec4 uWL_SGDir[3];
uniform vec4 uWL_SGCol[3];
uniform vec4 uWL_Base[3];
// 粗糙面從四面八方收到的光。整個環境都是 1 時剛好得到 1
vec3 worldDiffuse(vec3 n) {
  vec4 vN = vec4(n, 1.0);
  vec3 x1 = vec3(dot(uWL_SH[0], vN), dot(uWL_SH[1], vN), dot(uWL_SH[2], vN));
  vec4 vB = n.xyzz * n.yzzx;
  vec3 x2 = vec3(dot(uWL_SH[3], vB), dot(uWL_SH[4], vB), dot(uWL_SH[5], vB));
  float vC = n.x * n.x - n.y * n.y;
  return max(x1 + x2 + uWL_SH[6].rgb * vC, vec3(0.0));
}
// 一團柔光被粗糙度 rough 的表面反射後，從某個角度看有多亮
float worldEvalSGKernel(float cosTheta, float lam, float rough) {
  float c = clamp(cosTheta, -1.0, 1.0);
  float l = max(lam, 0.0);
  float r = clamp(rough, 0.02, 1.0);
  float a = r * r;
  float a2 = a * a;
  float cNeg = min(c, 0.0);
  float cNeg2 = cNeg * cNeg;
  float xGap = cNeg2 / (1.0 + sqrt(max(1.0 - cNeg2, 0.0)));
  float mu1 = 1.0 - 0.08795 * a;
  float mu2 = 1.0 - 0.37744 * a;
  float x1 = max((1.0 - mu1 * c) - xGap, 0.0);
  float x2 = max((1.0 - mu2 * c) - xGap, 0.0);
  float v1 = 2.60352 * a2 + 0.0 * a;
  float v2 = 0.04999 * a2 + 0.0 * a + 1.27441 * r;
  float lv1 = l * v1;
  float lv2 = l * v2;
  float k1 = l / (1.0 + 1.04004 * lv1);
  float g1 = exp(-min(l * xGap + k1 * x1, 11.5)) / (1.0 + 0.48828 * lv1);
  float k2 = l / (1.0 + 0.20386 * lv2);
  float g2 = exp(-min(l * xGap + k2 * x2, 11.5)) / max(1.0 + 0.1698 * lv2 + -0.09827 * lv2 * a, 0.25);
  float lTerm = lv2 / (1.0 + lv2);
  float w = clamp(a * (1.5 + 1.49805 * lTerm), 0.0, 1.0);
  return clamp(mix(g1, g2, w), 0.0, 1.0);
}
// 粗糙面反射到的環境，不必讀貼圖。光滑的面仍要用 envLight，柔光拼不出清楚的倒影
vec3 worldSpec(vec3 R, float rough) {
  float r = clamp(rough, 0.02, 1.0);
  float t = 0.5 + 0.5 * dot(R, uWL_Base[2].xyz) * (1.0 - 0.35 * r * r);
  vec3 c = mix(uWL_Base[1].rgb, uWL_Base[0].rgb, clamp(t, 0.0, 1.0));
  c += uWL_SGCol[0].rgb * worldEvalSGKernel(dot(R, uWL_SGDir[0].xyz), uWL_SGDir[0].w, r);
  c += uWL_SGCol[1].rgb * worldEvalSGKernel(dot(R, uWL_SGDir[1].xyz), uWL_SGDir[1].w, r);
  c += uWL_SGCol[2].rgb * worldEvalSGKernel(dot(R, uWL_SGDir[2].xyz), uWL_SGDir[2].w, r);
  return max(c, vec3(0.0));
}
// 粗糙金屬從某個角度看，總共反射回多少光（.x 全部，.y 只在斜角才有的那份）
vec2 ggxDirAlbedo(float muRaw, float roughRaw) {
  float u = clamp(muRaw, 0.01, 1.0);
  float r = clamp(roughRaw, 0.02, 1.0);
  float a = r * r;
  float a2 = a * a;
  float tE = a / (u + 1.27051 * a);
  float t1mt = tE * (1.0 - tE);
  float tu = tE * u;
  float nBody = 0.96582 + 3.99609 * u + -0.5542 * r + -2.95898 * u * r;
  float dBody = max(1.0 + 0.51855 * u + 0.25244 * r, 0.25);
  float nGrz = 0.22266 * t1mt + 1.47363 * t1mt * r + -0.74561 * tu + -0.27686 * tE * r + -0.2937 * tE * tE * r;
  float dGrz = max(1.0 + -0.224 * tE + -0.41577 * r + 0.51318 * tu, 0.25);
  float E = clamp(1.0 - (a2 * (nBody / dBody) + nGrz / dGrz), 0.05, 1.0);

  float m = 1.0 - u;
  float m2 = m * m;
  float m5 = m2 * m2 * m;
  float tB = a / (u + 1.98926 * a);
  float nB1 = 1.0 + -0.88623 * tB + -0.61621 * r;
  float dB1 = max(1.0 + -0.68896 * tB + -0.9541 * tB * tB + -0.79932 * r + 5.23438 * tB * r, 0.25);
  float nB2 = -0.1731 + 0.35425 * m + -0.08826 * tB;
  float dB2 = max(1.0 + -0.77832 * r + 5.08594 * tB, 0.25);
  float EB = clamp(m5 * (nB1 / dB1) + (a * r * nB2) / dB2, 0.0, E);
  return vec2(E, EB);
}
// 上面那個值對所有角度的平均
float ggxAvgAlbedo(float roughRaw) {
  float r = clamp(roughRaw, 0.02, 1.0);
  float a = r * r;
  float num = -0.06995 + r * (1.09375 + -0.49121 * r);
  float den = max(1.0 + r * (-0.8999 + 0.80225 * r), 0.25);
  return clamp(1.0 - a * (num / den), 0.1, 1.0);
}
// 直射光的高光：光在粗糙表面彈好幾次的份也算進去，越粗越不會變暗
vec3 worldMultiScatterGGX_F(vec3 N, vec3 V, vec3 L, float roughRaw, vec3 F0avg, vec3 Fvh, out vec3 kSpec) {
  float nv = clamp(dot(N, V), 0.01, 1.0);
  float nl = clamp(dot(N, L), 0.0, 1.0);
  float r = clamp(roughRaw, 0.04, 1.0);
  float a = max(r * r, 0.01);
  float a2 = a * a;

  vec2 eV = ggxDirAlbedo(nv, r);
  float Eavg = ggxAvgAlbedo(r);
  vec3 Favg = F0avg + (1.0 - F0avg) * 0.047619;
  vec3 Fms = (Favg * Favg * Eavg) / max(vec3(1.0) - Favg * (1.0 - Eavg), vec3(0.002));
  vec3 EssV = F0avg * (eV.x - eV.y) + vec3(eV.y);
  kSpec = clamp(EssV + Fms * (1.0 - eV.x), vec3(0.0), vec3(1.0));
  if (nl <= 0.0001) return vec3(0.0);

  vec3 H = normalize(V + L);
  float nh = max(dot(N, H), 0.0);

  // Cancellation-free sin^2(theta_h) via cross(N, H): immune to 1 - nh^2 FP16 precision loss!
  vec3 NxH = cross(N, H);
  float sin2H = dot(NxH, NxH);
  float q = min(a / max(sin2H + a2 * nh * nh, 0.0001), 100.0);
  float gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  float gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  float Vis = 0.5 / max(gv + gl, 0.003);
  // Factored product q * (q * Vis) stays strictly < 25600 << 65504 in FP16 even at grazing mirror!
  float qVis = min(q * Vis, 256.0);
  float DVis = min(q * qVis * 0.31831, 4096.0);
  vec3 fSS = DVis * Fvh;

  vec2 eL = ggxDirAlbedo(nl, r);
  float msGeo = ((1.0 - eV.x) * (1.0 - eL.x)) / max(3.14159 * (1.0 - Eavg), 0.002);
  vec3 fMS = Fms * msGeo;
  return fSS + fMS;
}
// 環境光該反射幾成。全反射的金屬不論多粗都剛好是 1
vec3 worldEnvBRDF(float nvRaw, float roughRaw, vec3 F0, out vec3 kSpec) {
  float nv = clamp(nvRaw, 0.01, 1.0);
  float r = clamp(roughRaw, 0.04, 1.0);
  vec2 eV = ggxDirAlbedo(nv, r);
  float Eavg = ggxAvgAlbedo(r);
  vec3 Favg = F0 + (1.0 - F0) * 0.047619;
  vec3 Fms = (Favg * Favg * Eavg) / max(vec3(1.0) - Favg * (1.0 - Eavg), vec3(0.002));
  vec3 Rss = F0 * (eV.x - eV.y) + vec3(eV.y);
  vec3 Rtot = clamp(Rss + Fms * (1.0 - eV.x), vec3(0.0), vec3(1.0));
  kSpec = Rtot;
  return Rtot;
}
