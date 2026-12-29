/* ───────────── 全場共用光場（由 src/shaders/lib-worldlight.glsl 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { refFlatVec4Arr } from '../helpers';

const { Fn, float, vec2, vec3, vec4, dot, exp, max, clamp, mix } = TSL as any;

export const ggxDirAlbedo: any = /*@__PURE__*/ Fn(([muRaw, roughRaw]: any) => {
  const u = clamp(muRaw, 0.01, 1.0);
  const r = clamp(roughRaw, 0.02, 1.0);
  const a = r.mul(r);
  const a2 = a.mul(a);
  const tE = a.div(u.add(a.mul(1.27051)));
  const t1mt = tE.mul(float(1.0).sub(tE));
  const tu = tE.mul(u);
  const nBody = float(0.96582).add(u.mul(3.99609)).add(r.mul(-0.5542)).add(u.mul(r).mul(-2.95898));
  const dBody = max(float(1.0).add(u.mul(0.51855)).add(r.mul(0.25244)), 0.25);
  const nGrz = t1mt
    .mul(0.22266)
    .add(t1mt.mul(r).mul(1.47363))
    .add(tu.mul(-0.74561))
    .add(tE.mul(r).mul(-0.27686))
    .add(tE.mul(tE).mul(r).mul(-0.2937));
  const dGrz = max(float(1.0).add(tE.mul(-0.224)).add(r.mul(-0.41577)).add(tu.mul(0.51318)), 0.25);
  const E = clamp(float(1.0).sub(a2.mul(nBody.div(dBody)).add(nGrz.div(dGrz))), 0.05, 1.0);

  const m = float(1.0).sub(u);
  const m2 = m.mul(m);
  const m5 = m2.mul(m2).mul(m);
  const tB = a.div(u.add(a.mul(1.98926)));
  const nB1 = float(1.0).add(tB.mul(-0.88623)).add(r.mul(-0.61621));
  const dB1 = max(
    float(1.0)
      .add(tB.mul(-0.68896))
      .add(tB.mul(tB).mul(-0.9541))
      .add(r.mul(-0.79932))
      .add(tB.mul(r).mul(5.23438)),
    0.25,
  );
  const nB2 = float(-0.1731).add(m.mul(0.35425)).add(tB.mul(-0.08826));
  const dB2 = max(float(1.0).add(r.mul(-0.77832)).add(tB.mul(5.08594)), 0.25);
  const EB = clamp(m5.mul(nB1.div(dB1)).add(a.mul(r).mul(nB2).div(dB2)), 0.0, E);
  return vec2(E, EB);
}).setLayout({
  name: 'wk_ggxDirAlbedo',
  type: 'vec2',
  inputs: [
    { name: 'muRaw', type: 'float' },
    { name: 'roughRaw', type: 'float' },
  ],
});

export const worldGain: any = /*@__PURE__*/ Fn(([F0, E]: any) =>
  vec3(1.0).add(F0.mul(float(1.0).div(E).sub(1.0))),
).setLayout({
  name: 'wk_worldGain',
  type: 'vec3',
  inputs: [
    { name: 'F0', type: 'vec3' },
    { name: 'E', type: 'float' },
  ],
});

export const worldEnv: any = /*@__PURE__*/ Fn(([F0, e]: any) =>
  F0.mul(e.x.sub(e.y)).add(e.y).mul(worldGain(F0, e.x)),
).setLayout({
  name: 'wk_worldEnv',
  type: 'vec3',
  inputs: [
    { name: 'F0', type: 'vec3' },
    { name: 'e', type: 'vec2' },
  ],
});

/** 綁定 uWL_SH / uWL_SGDir / uWL_SGCol / uWL_Base 並提供 worldDiffuse / worldSpec */
export function makeWorldLight(U: Record<string, any>) {
  const uWL_SH = refFlatVec4Arr(U.uWL_SH, 7);
  const uWL_SGDir = refFlatVec4Arr(U.uWL_SGDir, 3);
  const uWL_SGCol = refFlatVec4Arr(U.uWL_SGCol, 3);
  const uWL_Base = refFlatVec4Arr(U.uWL_Base, 3);

  const worldDiffuse = Fn(([n]: any) => {
    const vN = vec4(n, 1.0);
    const x1 = vec3(
      dot(uWL_SH.element(0), vN),
      dot(uWL_SH.element(1), vN),
      dot(uWL_SH.element(2), vN),
    );
    const vB = n.xyzz.mul(n.yzzx);
    const x2 = vec3(
      dot(uWL_SH.element(3), vB),
      dot(uWL_SH.element(4), vB),
      dot(uWL_SH.element(5), vB),
    );
    const vC = n.x.mul(n.x).sub(n.y.mul(n.y));
    return max(x1.add(x2).add(uWL_SH.element(6).xyz.mul(vC)), vec3(0.0));
  });

  const worldSpec = Fn(([R, rough]: any) => {
    const a = rough.mul(rough);
    const w = float(0.5).div(max(a.mul(a), 0.001));
    const d0 = uWL_SGDir.element(0);
    const d1 = uWL_SGDir.element(1);
    const d2 = uWL_SGDir.element(2);
    const l = vec3(d0.w, d1.w, d2.w);
    const k = w.div(l.add(w));
    const g = exp(l.mul(k).mul(vec3(dot(R, d0.xyz), dot(R, d1.xyz), dot(R, d2.xyz)).sub(1.0))).mul(k);
    return mix(uWL_Base.element(1).xyz, uWL_Base.element(0).xyz, float(0.5).add(dot(R, uWL_Base.element(2).xyz).mul(0.5)))
      .add(uWL_SGCol.element(0).xyz.mul(g.x))
      .add(uWL_SGCol.element(1).xyz.mul(g.y))
      .add(uWL_SGCol.element(2).xyz.mul(g.z));
  });

  return { worldDiffuse, worldSpec };
}
