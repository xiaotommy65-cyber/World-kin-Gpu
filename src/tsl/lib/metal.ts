/* ───────────── 機體金屬與環境反射庫（由 src/shaders/lib-metal.glsl 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { SLIM, aaaU } from '../../js/aaa';
import { refTex2D, refU } from '../helpers';
import { sampleSpaceIBL, sampleSpaceIrradiance } from '../craft/ibl';
import { makeWorldLight } from './worldlight';

const {
  Fn,
  If,
  float,
  vec2,
  vec3,
  floor,
  abs,
  sqrt,
  exp,
  acos,
  atan,
  dot,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  fract,
  sin,
  cos,
  screenCoordinate,
  dFdx,
  dFdy,
} = TSL as any;

export const ggx: any = /*@__PURE__*/ Fn(([nh, a]: any) => {
  const a2 = a.mul(a);
  const d = nh.mul(nh).mul(a2.sub(1.0)).add(1.0);
  return a2.div(d.mul(d));
}).setLayout({
  name: 'wk_ggx',
  type: 'float',
  inputs: [
    { name: 'nh', type: 'float' },
    { name: 'a', type: 'float' },
  ],
});

export const glint: any = /*@__PURE__*/ Fn(([f0, g, nh, nl, nv, vh, a]: any) => {
  const f = float(1.0).sub(vh);
  const f2 = f.mul(f);
  const fres = f0.add(vec3(1.0).sub(f0).mul(f2.mul(f2).mul(f)));
  return fres
    .mul(g)
    .mul(ggx(nh, a).mul(0.5).div(mix(nl.mul(nv).mul(2.0), nl.add(nv), a)).mul(nl).mul(smoothstep(0.0, 0.22, nl)));
}).setLayout({
  name: 'wk_glint',
  type: 'vec3',
  inputs: [
    { name: 'f0', type: 'vec3' },
    { name: 'g', type: 'vec3' },
    { name: 'nh', type: 'float' },
    { name: 'nl', type: 'float' },
    { name: 'nv', type: 'float' },
    { name: 'vh', type: 'float' },
    { name: 'a', type: 'float' },
  ],
});

export const eyeLight: any = /*@__PURE__*/ Fn(([R, V]: any) => {
  const f = dot(R, V).mul(0.5).add(0.5);
  return vec3(0.13, 0.137, 0.147).mul(f.mul(f).mul(f));
}).setLayout({
  name: 'wk_eyeLight',
  type: 'vec3',
  inputs: [
    { name: 'R', type: 'vec3' },
    { name: 'V', type: 'vec3' },
  ],
});

export const edgeD: any = /*@__PURE__*/ Fn(([E]: any) => min(min(E.x, E.y), min(E.z, E.w))).setLayout({
  name: 'wk_edgeD',
  type: 'float',
  inputs: [{ name: 'E', type: 'vec4' }],
});

export const edgeN: any = /*@__PURE__*/ Fn(([a, b, e, px]: any) => {
  const q = max(float(0.0011), px.mul(1.25));
  return normalize(mix(normalize(a), normalize(b), smoothstep(q, 0.0, e).mul(0.92).mul(min(1.0, float(0.0024).div(px)))));
}).setLayout({
  name: 'wk_edgeN',
  type: 'vec3',
  inputs: [
    { name: 'a', type: 'vec3' },
    { name: 'b', type: 'vec3' },
    { name: 'e', type: 'float' },
    { name: 'px', type: 'float' },
  ],
});

export const edgeW: any = /*@__PURE__*/ Fn(([e, px, gr, fi]: any) =>
  mix(
    smoothstep(0.0, 0.1, gr.mul(0.62).add(fi.mul(0.55)).sub(0.5).sub(e.mul(210.0))),
    smoothstep(0.0024, 0.0, e).mul(0.38),
    smoothstep(0.0007, 0.0022, px),
  ),
).setLayout({
  name: 'wk_edgeW',
  type: 'float',
  inputs: [
    { name: 'e', type: 'float' },
    { name: 'px', type: 'float' },
    { name: 'gr', type: 'float' },
    { name: 'fi', type: 'float' },
  ],
});

export const edgeL: any = /*@__PURE__*/ Fn(([e, px, at]: any) =>
  float(1.0)
    .sub(smoothstep(0.0, px.mul(1.1), abs(e.sub(at)).sub(0.00014)))
    .mul(float(1.0).sub(smoothstep(0.0008, 0.0022, px)))
    .mul(min(1.0, float(0.00055).div(px).add(0.2))),
).setLayout({
  name: 'wk_edgeL',
  type: 'float',
  inputs: [
    { name: 'e', type: 'float' },
    { name: 'px', type: 'float' },
    { name: 'at', type: 'float' },
  ],
});

/** 必須在 uniform control flow 中呼叫（含 dFdx / dFdy） */
export const specA: any = /*@__PURE__*/ Fn(([n, ro]: any) => {
  const x = dFdx(n);
  const y = dFdy(n);
  const a = max(ro.mul(ro), 0.02);
  return sqrt(min(1.0, a.mul(a).add(min(dot(x, x).add(dot(y, y)).mul(0.25), 0.1))));
}).setLayout({
  name: 'wk_specA',
  type: 'float',
  inputs: [
    { name: 'n', type: 'vec3' },
    { name: 'ro', type: 'float' },
  ],
});

/** 綁定 lightU 並提供 starSky / envLight / selfSh / envRough + worldDiffuse / worldSpec */
export function makeMetalLib(U: Record<string, any>) {
  const { worldDiffuse, worldSpec } = makeWorldLight(U);

  const tS0 = refTex2D(U.tS0);
  const tS1 = refTex2D(U.tS1);
  const tSh = U.tSh ? refTex2D(U.tSh) : null;
  const uSkyM = refU(U.uSkyM, 'float');
  const uShOn = U.uShOn ? refU(U.uShOn, 'float') : float(0.0);
  const uC0 = refU(U.uC0, 'vec4');
  const uGnd = refU(U.uGnd, 'vec3');
  const uGlow = refU(U.uGlow, 'vec3');
  const uAirC = refU(U.uAirC, 'vec3');
  const uE = refU(U.uE, 'mat3');
  const uSunW = refU(U.uSunW, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAAA = refU(aaaU.uAAA, 'float');
  const uIBL = refU(aaaU.uIBL, 'float');
  const tIBL = refTex2D(aaaU.tIBL);

  const starSky = Fn(([d]: any) => {
    const u = vec2(atan(d.z, d.x.negate()).div(6.2831853), float(1.0).sub(acos(clamp(d.y, -1.0, 1.0)).div(3.14159265)));
    return mix(tS0.sample(u).level(0.0).rgb, tS1.sample(u).level(0.0).rgb, uSkyM);
  });

  const envLight = Fn(([R, ro]: any) => {
    const r = uE.mul(R).toVar();
    const c = vec3(0.0).toVar();
    // 環境光貼圖好了就只讀它，原版那套天空與行星反光不必再算一次
    const live = uAAA.mul(uIBL).greaterThan(0.5);
    If(live, () => {
      c.assign(sampleSpaceIBL(tIBL, r, ro).mul(0.92));
    }).Else(() => {
      c.assign(min(starSky(r), vec3(1.5)).mul(1.6));
    });
    If(live.not().and(uC0.w.greaterThan(0.5)), () => {
      const s = uE.mul(uSunW);
      const b = dot(uC0.xyz, r);
      const q = dot(uC0.xyz, uC0.xyz);
      const g = b.mul(b).sub(q).add(1.0);
      const w = float(0.02).add(ro.mul(0.5));
      const hit = smoothstep(w.negate(), w, g).mul(step(b, 0.0));
      const p = normalize(uC0.xyz.add(r.mul(b.negate().sub(sqrt(max(g, 0.0))))));
      const day = smoothstep(-0.12, 0.6, dot(p, s));
      const rim = exp(
        max(sqrt(max(q.sub(b.mul(b)), 0.0)).sub(1.0), 0.0)
          .negate()
          .mul(float(18.0).sub(ro.mul(12.0))),
      )
        .mul(step(b, 0.0))
        .mul(float(1.0).sub(hit.mul(0.6)));
      c.assign(
        mix(c, uGnd.mul(float(0.03).add(day.mul(1.25))).mul(uSunC).add(uGlow), hit).add(
          uAirC.mul(uSunC).mul(rim).mul(float(0.03).add(day.mul(0.9))),
        ),
      );
    });
    return c;
  });

  /** 自陰影：原版 3×3 PCF；AAA 模式升級為 16 點旋轉泊松盤 PCSS 軟陰影（依遮蔽距離自動柔化半影） */
  const POISSON_12: [number, number][] = [
    [-0.326, -0.406],
    [-0.84, -0.074],
    [-0.696, 0.457],
    [-0.203, 0.621],
    [0.962, -0.195],
    [0.473, -0.48],
    [0.519, 0.767],
    [0.185, -0.893],
    [0.507, 0.064],
    [0.896, 0.412],
    [-0.322, -0.933],
    [-0.792, -0.598],
  ];

  const selfSh = Fn(([v, nl]: any) => {
    if (!tSh) return float(1.0);
    const res = float(1.0).toVar();
    const outOfBounds = max(max(abs(v.x), abs(v.y)), abs(v.z)).greaterThan(0.98);
    If(uShOn.greaterThanEqual(0.5).and(outOfBounds.not()), () => {
      const shUv = vec2(v.x.mul(0.5).add(0.5), float(0.5).sub(v.y.mul(0.5)));
      const slope = min(sqrt(max(float(1.0).sub(nl.mul(nl)), 0.0)).div(max(nl, 0.05)), 4.0);
      const z = float(0.5).sub(v.z.mul(0.5)).add(0.003).add(slope.mul(0.0042));

      // 手機：機身在畫面上只有幾公分，軟陰影的半影看不出來，用原版九點
      const soft = () => {
        // 交錯梯度噪點逐像素旋轉泊松盤（徹底消除軟陰影鋸齒與規律網點）
        const ang = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))))).mul(6.2831853);
        const ca = cos(ang);
        const sa = sin(ang);
        const rot = (ox: number, oy: number) => vec2(ca.mul(ox).sub(sa.mul(oy)), sa.mul(ox).add(ca.mul(oy)));

        // Stage 1: 4 點遮蔽物距離估算（Blocker Search）決定真實半影寬度
        const bSum = float(0.0).toVar();
        const bCnt = float(0.0).toVar();
        for (let bi = 0; bi < 4; bi++) {
          const [ox, oy] = POISSON_12[bi * 3];
          const dVal = tSh.sample(clamp(shUv.add(rot(ox, oy).mul(0.0065)), vec2(0.002), vec2(0.998))).level(0.0).r;
          If(dVal.greaterThan(z), () => {
            bSum.addAssign(dVal.sub(z));
            bCnt.addAssign(1.0);
          });
        }
        const avgDist = select(bCnt.greaterThan(0.5), bSum.div(bCnt), float(0.0));
        // 貼合處維持銳利接觸陰影 (0.0018)，遠離遮蔽物時平滑展寬為柔和半影 (最高 0.0075)
        const rad = clamp(float(0.0018).add(avgDist.mul(0.095)), 0.0018, 0.0075);

        // Stage 2: 12 點旋轉泊松盤軟陰影過濾
        const sPcss = float(0.0).toVar();
        for (let k = 0; k < 12; k++) {
          const [ox, oy] = POISSON_12[k];
          const sampleUv = clamp(shUv.add(rot(ox, oy).mul(rad)), vec2(0.002), vec2(0.998));
          const shVal = tSh.sample(sampleUv).level(0.0).r;
          sPcss.addAssign(smoothstep(-0.0032, 0.0016, z.sub(shVal)));
        }
        res.assign(sPcss.div(12.0));
      };
      const plain = () => {
        const g = shUv.div(0.0021).sub(1.0);
        const i = floor(g);
        const f = g.sub(i);
        const s = float(0.0).toVar();
        const wx = [float(1.0).sub(f.x), float(1.0), f.x];
        const wy = [float(1.0).sub(f.y), float(1.0), f.y];
        for (let yi = 0; yi < 3; yi++) {
          for (let xi = 0; xi < 3; xi++) {
            const sampleUv = i.add(vec2(xi + 0.5, yi + 0.5)).mul(0.0021);
            const shVal = tSh.sample(sampleUv).level(0.0).r;
            s.addAssign(wx[xi].mul(wy[yi]).mul(smoothstep(-0.003, 0.0015, z.sub(shVal))));
          }
        }
        res.assign(s.mul(0.25));
      };
      if (SLIM) plain();
      else If(uAAA.greaterThan(0.5), soft).Else(plain);
    });
    return res;
  });

  const envRough = Fn(([R, E, ro]: any) => {
    const out = E.toVar();
    // AAA 動態太空 HDRI 已內建多階 Mipmap 粗糙度預過濾，全粗糙度區間保留真實星球與日冕反射
    If(uAAA.mul(uIBL).lessThan(0.5).and(ro.greaterThan(0.24)), () => {
      out.assign(mix(worldSpec(uE.mul(R), ro), E, smoothstep(0.46, 0.24, ro)));
    });
    return out;
  });

  const iblIrradiance = Fn(([N]: any) => sampleSpaceIrradiance(tIBL, uE.mul(N)).mul(uAAA).mul(uIBL));

  return { starSky, envLight, selfSh, envRough, iblIrradiance, worldDiffuse, worldSpec, uE, uSunW, uSunC, uAAA, uIBL };
}
