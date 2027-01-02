/* ───────────── 完整後製管線：自動測光、BloomNode 高光篩選、AgX／次元斬／引力透鏡／動態模糊／景深／黑白閃、邊緣自適應放大（M4 TSL） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { aaaU } from '../../js/aaa';
import { GFX } from '../../js/core';
import { makePassMat, passUV, refArr, refTex2D, refTex3D, refU, square } from '../helpers';
import { glMat3 } from '../lib/noise';

const {
  Fn,
  If,
  Loop,
  float,
  int,
  vec2,
  vec3,
  vec4,
  floor,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  log2,
  sin,
  cos,
  dot,
  length,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  screenUV,
  screenCoordinate,
  uniform,
} = TSL as any;

const uOne: any = uniform(1.0, 'float');

/** 光暈往下縮一層；th > 0 時（第一層）只留下亮的部分。AAA 模式另把很亮的壓柔一點，夜面的船殼與光環才不會泛白 */
export function createBloomDownMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const px = refU(U.px, 'vec2');
  const th = refU(U.th, 'float');
  const uAAA = refU(aaaU.uAAA, 'float');
  const frag = Fn(() => {
    const u = passUV();
    const at = (x: number, y: number) => t.sample(u.add(px.mul(vec2(x, y)))).level(0.0).rgb;
    const c = at(0, 0).mul(4.0).add(at(1, 1)).add(at(-1, -1)).add(at(1, -1)).add(at(-1, 1)).div(8.0).toVar();
    If(th.greaterThan(0.0), () => {
      const l = max(c.r, max(c.g, c.b));
      const raw = min(max(c, vec3(0.0)).mul(smoothstep(th.mul(0.55), th.mul(1.6), l)), vec3(14.0));
      c.assign(mix(raw, raw.div(vec3(1.0).add(raw.mul(0.22))), uAAA));
    });
    return vec4(c, 1.0);
  });
  return makePassMat(frag(), U);
}

/** 光暈往上疊一層：放大、抹勻，加到大一號的那張上 */
export function createBloomUpMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const px = refU(U.px, 'vec2');
  const k = refU(U.k, 'float');
  const frag = Fn(() => {
    const u = passUV();
    const c = vec3(0.0).toVar();
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const w = (i ? 1 : 2) * (j ? 1 : 2);
        c.addAssign(t.sample(u.add(px.mul(vec2(i, j)))).level(0.0).rgb.mul(w / 16));
      }
    return vec4(c.mul(k), 1.0);
  });
  return makePassMat(frag(), U, {
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    transparent: true,
  });
}

/** 原版 AgX 色調映射（Troy Sobotka / Benjamin Wrensch 多項式近似，輸出已含顯示 gamma） */
const AGX_X = GFX.real ? 1.5 : 1.6;
const AGX_Y = GFX.real ? 1.62 : 1.5;
const AGX_Z = GFX.real ? 1.22 : 1.35;
const AGX_W = 0.1;

const AGX_IN = glMat3(0.842479, 0.0423282, 0.0423757, 0.0784336, 0.8784686, 0.0784336, 0.0792237, 0.0791661, 0.879143);
const AGX_OUT = glMat3(1.196879, -0.0528969, -0.0529716, -0.0980209, 1.151903, -0.0980435, -0.0990297, -0.0989612, 1.151074);

export const agxToneMap: any = /*@__PURE__*/ Fn(([cIn]: any) => {
  const redShift = max(cIn.r.sub(max(cIn.g, cIn.b)), 0.0).mul(smoothstep(0.2, 1.6, cIn.r)).mul(AGX_W);
  const c0 = vec3(cIn.r, cIn.g.add(redShift), cIn.b);
  const c1 = AGX_IN.mul(c0.mul(AGX_X));
  const c2 = clamp(log2(max(c1, vec3(1e-10))).add(12.47393).div(16.5), vec3(0.0), vec3(1.0));
  const a = c2.mul(c2);
  const b = a.mul(a);
  const c3 = b
    .mul(a)
    .mul(15.5)
    .sub(b.mul(c2).mul(40.14))
    .add(b.mul(31.96))
    .sub(a.mul(c2).mul(6.868))
    .add(a.mul(0.4298))
    .add(c2.mul(0.1191))
    .sub(0.00232);
  const c4 = pow(max(c3, vec3(0.0)), vec3(AGX_Y));
  const lum = dot(c4, vec3(0.2126, 0.7152, 0.0722));
  const c5 = mix(vec3(lum), c4, AGX_Z);
  return clamp(AGX_OUT.mul(c5), vec3(0.0), vec3(1.0));
}).setLayout({
  name: 'wk_agx',
  type: 'vec3',
  inputs: [{ name: 'cIn', type: 'vec3' }],
});

/** 1. 自動測光 100 點 ping-pong（meter.frag） */
export function createMeterMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uPrev = refTex2D(U.uPrev);
  const uRate = refU(U.uRate, 'float');

  const frag = Fn(() => {
    const s = float(0.0).toVar();
    const w = float(0.001).toVar();
    const lim = int(10).add(int(uOne).sub(int(1))).toVar();
    Loop({ start: int(0), end: lim, type: 'int', name: 'y' }, ({ y }: any) => {
      Loop({ start: int(0), end: lim, type: 'int', name: 'x' }, ({ x }: any) => {
        const u = vec2(float(x).add(0.5), float(y).add(0.5)).div(10.0);
        const q = u.sub(0.5);
        const l = dot(min(t.sample(u).level(0.0).rgb, vec3(6.0)), vec3(0.3, 0.59, 0.11));
        const k = smoothstep(0.012, 0.06, l).mul(exp(dot(q, q).mul(-3.5)));
        s.addAssign(l.mul(k));
        w.addAssign(k);
      });
    });
    const L = s.div(w);
    const area = clamp(w.div(22.0), 0.0, 1.0);
    const e = mix(1.0, clamp(pow(float(0.3).div(max(L, 0.01)), 0.55), 0.44, 1.45), area);
    const p0 = uPrev.sample(vec2(0.5, 0.5)).level(0.0).r;
    const p = select(p0.greaterThan(0.1).and(p0.lessThan(4.0)), p0, float(1.0));
    return vec4(mix(p, e, uRate), L, area, 1.0);
  });

  return makePassMat(frag(), U);
}

/** 2. 完整後製合成節點（1:1 對應 post-final.frag，直接接入 RenderPipeline.outputNode）。
    has 說明這一支要不要編進特殊效果：數值是 0 的段落雖然不會跑，仍會佔住顯示卡的暫存空間，手機特別明顯。
    shock＝斬擊、玻璃、黑洞、震波、色散、蓄力、閃光、黑白閃、景深、分割對照；blur＝動態模糊；near＝貼地與電腦才有的那幾層。
    沒有編進去的效果，數值必須是 0，由 render.ts 的 mood() 把關 */
export function buildPostFinalNode(
  sceneTexNode: any,
  bloomTexNode: any,
  U: Record<string, any>,
  has = { shock: true, blur: true, near: true },
) {
  const uBloom = refU(U.uBloom, 'float');
  const uSharp = refU(U.uSharp, 'float');
  const uGrade = refU(U.uGrade, 'vec2');
  const uPx = refU(U.uPx, 'vec2');
  const uExpo = refU(U.uExpo, 'float');
  const tE = refTex2D(U.tE);
  const uAd = refU(U.uAd, 'float');
  const uOut = refU(U.uOut, 'float');
  const uMB = refU(U.uMB, 'float');
  const uMV = refU(U.uMV, 'mat4');
  const uRush = refU(U.uRush, 'vec4');
  const uCA = refU(U.uCA, 'float');
  const uAsp = refU(U.uAsp, 'float');
  const uTime = refU(U.uTime, 'float');
  const uDim = refU(U.uDim, 'float');
  const uHush = refU(U.uHush, 'vec3');
  const uFlash = refU(U.uFlash, 'vec3');
  const uInk = refU(U.uInk, 'vec4');
  const uCut = refU(U.uCut, 'vec4');
  const uGlass = refU(U.uGlass, 'vec3');
  const uLens = refArr(U.uLens, 'vec4');
  const uPinch = refU(U.uPinch, 'vec4');
  const tDof = refTex2D(U.tDof);
  const uDof = refU(U.uDof, 'vec2');
  const tAO = refTex2D(U.tAO);
  const uAOOn = refU(U.uAOOn, 'float');
  const tRays = refTex2D(U.tRays);
  const uRaysOn = refU(U.uRaysOn, 'float');
  const tVol = refTex2D(U.tVol);
  const uVolOn = refU(U.uVolOn, 'float');
  const tAna = refTex2D(U.tAna);
  const uAnaOn = refU(U.uAnaOn, 'float');
  const tSSR = refTex2D(U.tSSR);
  const uSSROn = refU(U.uSSROn, 'float');
  const tSSGI = refTex2D(U.tSSGI);
  const uSSGIOn = refU(U.uSSGIOn, 'float');
  const tLut3D = refTex3D(aaaU.tLut3D);
  const uLook = refU(aaaU.uLook, 'float');
  const uLutOn = refU(aaaU.uLutOn, 'float');
  const tLensDirt = refTex2D(aaaU.tLensDirt);
  const uDirtOn = refU(aaaU.uDirtOn, 'float');
  const tCmp = refTex2D(U.tCmp);
  const uAAA = refU(aaaU.uAAA, 'float');
  const uSplit = refU(aaaU.uSplit, 'float');

  // 經典 WebGL UV（y=0 在底部、y=1 在頂部）轉 Three.js r188 RenderTarget 取樣 UV（v=0 在頂部）
  const toRT = (u: any) => vec2(u.x, float(1.0).sub(u.y));
  const h2 = (p: any) =>
    fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))).add(uGlass.z)).mul(43758.5453));

  const blurN = GFX.blur || 1;
  const blurDen = (GFX.blur || 0) + 1;

  return Fn(() => {
    // glUv 與原始 post-final.frag 的 vUv 完全一致（所有螢幕座標 uniform uCut/uLens/uPinch/uRush/uHush/uInk/uMV 無須改動）
    const vUv = vec2(screenUV.x, float(1.0).sub(screenUV.y));
    const uv = vUv.toVar();
    const A = vec2(uAsp, 1.0);
    const core = float(1.0).toVar();
    const rim = float(0.0).toVar();
    const frg = float(0.0).toVar();

    // 特殊效果整段：精簡的那幾支不編
    const when = (on: boolean, cond: any, fn: () => void) => {
      if (on) If(cond, fn);
    };
    // 次元斬錯位與碎玻璃 Voronoi 折射
    when(has.shock, uCut.w.greaterThan(0.0).or(uGlass.y.greaterThan(0.0)), () => {
      const T = vec2(cos(uCut.z), sin(uCut.z));
      const N = vec2(T.y.negate(), T.x);
      const d = uv.sub(uCut.xy).mul(A);
      const y = dot(d, N);
      const x = dot(d, T).toVar();
      const sg = select(y.lessThan(0.0), float(-1.0), float(1.0));
      const z = abs(y);
      const mv = T.mul(sg).mul(uCut.w).mul(float(0.35).add(exp(z.mul(-3.0)).mul(0.65))).toVar();
      If(uGlass.y.greaterThan(0.0), () => {
        const w = uGlass.y.mul(0.36);
        If(z.lessThan(w), () => {
          const q = pow(max(z.div(w), 0.0), 0.55);
          const g = vec2(
            x.mul(9.0).add(z.mul(sg).mul(float(7.0).add(sg.mul(4.0))).mul(select(T.x.mul(T.y).greaterThan(0.0), float(-1.0), float(1.0)))),
            z.div(w).mul(1.5).mul(sg),
          );
          const cell = floor(g);
          const id = cell.toVar();
          const a = float(9.0).toVar();
          const b = float(9.0).toVar();
          for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
              const n = cell.add(vec2(i, j));
              const r = n.add(h2(n)).sub(g);
              const l = abs(r.x).add(abs(r.y).mul(0.6)).add(abs(r.x.add(r.y)).mul(0.5));
              If(l.lessThan(a), () => {
                b.assign(a);
                a.assign(l);
                id.assign(n);
              }).Else(() => {
                b.assign(min(b, l));
              });
            }
          }
          const k = h2(id.add(7.0));
          const on = smoothstep(0.0, 0.1, float(1.0).sub(uGlass.x).mul(1.3).sub(0.3).sub(k.x.mul(0.6).mul(float(0.4).add(q)))).mul(
            step(q.add(k.y.mul(0.4)), 1.1),
          );
          const f = float(1.0).sub(uGlass.x);
          mv.addAssign(k.sub(0.5).mul(0.13).add(N.mul(sg).mul(0.03).mul(k.x)).mul(uGlass.y).mul(on).mul(float(0.3).add(uGlass.x)));
          const omq = float(1.0).sub(q);
          rim.assign(
            smoothstep(0.07, 0.0, b.sub(a))
              .mul(0.8)
              .mul(k.x)
              .mul(omq)
              .mul(omq)
              .add(k.y.mul(k.y).mul(k.y).mul(0.07))
              .mul(on)
              .mul(f)
              .mul(f),
          );
          frg.assign(on.mul(0.0022).mul(uGlass.y));
        });
      });
      uv.addAssign(mv.div(A));
    });

    // 3 格黑洞引力透鏡扭曲（B3 AAA 升級：非對稱多普勒愛因斯坦光子環 ＋ 引力透鏡光學色散）
    const lensGlow = vec3(0.0).toVar();
    const lensCA = vec2(0.0).toVar();
    for (let i = 0; has.shock && i < 3; i++) {
      const L = uLens.element(i);
      If(L.w.greaterThan(0.0), () => {
        const d = uv.sub(L.xy).mul(A).toVar();
        const rLen = length(d).toVar();
        const r = rLen.div(L.z).toVar();
        core.mulAssign(mix(1.0, smoothstep(0.7, 1.5, r), L.w));
        const k = smoothstep(0.9, 1.7, r).mul(exp(r.mul(-0.42))).mul(L.w).toVar();
        const a = k.mul(1.1);
        const q = d.mul(float(1.0).sub(k.mul(0.85)));
        const ca = cos(a);
        const sa = sin(a);
        // GLSL mat2(cos(a), -sin(a), sin(a), cos(a)) * q = vec2(ca*q.x + sa*q.y, -sa*q.x + ca*q.y)
        const qr = vec2(q.x.mul(ca).add(q.y.mul(sa)), q.x.negate().mul(sa).add(q.y.mul(ca)));
        uv.assign(L.xy.add(qr.div(A)));
        // B3 愛因斯坦光子環與引力色散
        If(uAAA.greaterThan(0.5), () => {
          const dirN = d.div(max(rLen, 1e-4));
          const ringSharp = exp(square(r.sub(1.06).mul(8.5)).negate());
          const haloSoft = exp(square(r.sub(1.18).mul(2.4)).negate()).mul(smoothstep(0.75, 1.05, r));
          // 非對稱相對論多普勒增亮（旋轉吸積方向一側偏藍白、另一側偏暖金橘）
          const dop = clamp(dirN.x.mul(0.55).add(dirN.y.mul(0.35)).add(0.5), 0.0, 1.0);
          const ringCol = mix(vec3(1.4, 0.72, 0.28), vec3(1.25, 1.4, 1.75), dop);
          lensGlow.addAssign(ringCol.mul(ringSharp.mul(1.35).add(haloSoft.mul(0.32))).mul(L.w));
          lensCA.addAssign(dirN.div(A).mul(k.mul(0.0042)));
        });
      });
    }

    // 衝擊捏縮（B3 AAA 升級：雙環超音速折射震波與稜鏡邊緣色散）
    when(has.shock, uPinch.w.notEqual(0.0), () => {
      const d = uv.sub(uPinch.xy).mul(A).toVar();
      const rLen = length(d).toVar();
      const r = rLen.div(uPinch.z).toVar();
      const baseWave = exp(r.mul(r).negate());
      uv.addAssign(d.div(A).mul(uPinch.w).mul(baseWave));
      If(uAAA.greaterThan(0.5), () => {
        const ringCrest = exp(square(r.sub(1.05).mul(4.5)).negate()).toVar();
        const dirN = d.div(max(rLen, 1e-4)).toVar();
        uv.addAssign(dirN.div(A).mul(uPinch.w).mul(ringCrest).mul(0.014));
        lensCA.addAssign(dirN.div(A).mul(abs(uPinch.w)).mul(ringCrest).mul(0.0035));
        lensGlow.addAssign(vec3(0.42, 0.78, 1.15).mul(ringCrest).mul(min(abs(uPinch.w).mul(1.8), 0.35)));
      });
    });

    // B3 高能光束／爆發熱浪微折射（複用已算好的 tAna 超高能區域，0 額外 RenderTarget；收斂門檻與幅度避免開火時把機砲金屬硬邊吹糊）
    If(uAAA.greaterThan(0.5).and(uAnaOn.greaterThan(0.5)), () => {
      const eHere = tAna.sample(toRT(uv)).level(0.0).rgb;
      const eLum = max(eHere.r, max(eHere.g, eHere.b));
      const heatMask = smoothstep(0.24, 0.95, eLum);
      If(heatMask.greaterThan(0.01), () => {
        const wx = sin(uv.y.mul(130.0).add(uTime.mul(19.0))).mul(cos(uv.x.mul(75.0).sub(uTime.mul(13.0))));
        const wy = cos(uv.x.mul(120.0).add(uTime.mul(17.0))).mul(sin(uv.y.mul(82.0).add(uTime.mul(11.0))));
        uv.addAssign(vec2(wx, wy).mul(heatMask).mul(0.00075));
      });
    });

    // 色散取樣（融合原版色散 + B3 引力透鏡與震波光學色散）
    const c = vec3(0.0).toVar();
    if (has.shock) {
      const o = uv.sub(0.5).mul(uCA).add(vec2(cos(uCut.z), sin(uCut.z)).mul(frg)).add(lensCA);
      c.assign(
        vec3(
          sceneTexNode.sample(toRT(uv.add(o))).level(0.0).r,
          sceneTexNode.sample(toRT(uv)).level(0.0).g,
          sceneTexNode.sample(toRT(uv.sub(o))).level(0.0).b,
        ),
      );
    } else c.assign(sceneTexNode.sample(toRT(uv)).level(0.0).rgb);
    c.addAssign(lensGlow);

    // 動態模糊（鏡頭旋轉 + 衝刺放射模糊）
    const bl = float(0.0).toVar();
    when(has.blur, uMB.greaterThan(0.0), () => {
      const q = uMV.mul(vec4(uv.mul(2.0).sub(1.0), 1.0, 1.0));
      const v0 = uv.sub(q.xy.div(q.w).mul(0.5).add(0.5)).add(uv.sub(0.5).mul(uRush.w));
      const e = uv.sub(uRush.xy).mul(A);
      const v1 = v0.mul(uMB.mul(0.55)).mul(smoothstep(uRush.z.mul(0.8), uRush.z.mul(1.5), length(e)));
      const l0 = length(v1.mul(A));
      const v = v1.mul(min(1.0, float(0.035).div(max(l0, 1e-5))));
      const l = min(l0, 0.035);
      bl.assign(smoothstep(0.0012, 0.004, l));
      If(bl.greaterThan(0.0), () => {
        const j = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
        const s = c.toVar();
        const lim = int(blurN).add(int(uOne).sub(int(1))).toVar();
        Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, ({ i }: any) => {
          const off = v.mul(float(i).add(j).div(float(blurN)).sub(0.5).mul(2.0));
          s.addAssign(min(sceneTexNode.sample(toRT(uv.sub(off))).level(0.0).rgb, vec3(12.0)));
        });
        c.assign(mix(c, s.div(float(blurDen)), bl));
      });
    });

    // 景深合成
    when(has.shock, uDof.x.greaterThan(0.0), () => {
      const q = tDof.sample(toRT(uv)).level(0.0);
      const s = smoothstep(0.25, 0.75, q.a);
      const blended = select(uDof.y.greaterThan(0.5), mix(q.rgb, c, s), q.rgb.add(c.mul(float(1.0).sub(q.a))));
      c.assign(mix(c, blended, uDof.x));
      bl.assign(max(bl, uDof.x.mul(select(uDof.y.greaterThan(0.5), float(1.0).sub(s), q.a))));
    });

    // 四鄰銳化：原版 1:1 維持經典四鄰非銳化遮罩；AAA 升級零額外採樣 CAS（對比自適應銳化），拉回 1080p 宇宙微細節且不產生高光白邊
    const cE = sceneTexNode.sample(toRT(uv.add(vec2(uPx.x, 0.0)))).level(0.0).rgb;
    const cW = sceneTexNode.sample(toRT(uv.sub(vec2(uPx.x, 0.0)))).level(0.0).rgb;
    const cN = sceneTexNode.sample(toRT(uv.add(vec2(0.0, uPx.y)))).level(0.0).rgb;
    const cS = sceneTexNode.sample(toRT(uv.sub(vec2(0.0, uPx.y)))).level(0.0).rgb;
    const nb = cE.add(cW).add(cN).add(cS).mul(0.25);
    If(uAAA.greaterThan(0.5), () => {
      // 在軟壓縮空間（x / (1 + x)）算 CAS 局域最小/最大對比，天然抑制高能發光體白暈，精準銳化地表／船殼／座艙細節
      const tC = c.div(vec3(1.0).add(max(c, vec3(0.0))));
      const tE = cE.div(vec3(1.0).add(max(cE, vec3(0.0))));
      const tW = cW.div(vec3(1.0).add(max(cW, vec3(0.0))));
      const tN = cN.div(vec3(1.0).add(max(cN, vec3(0.0))));
      const tS = cS.div(vec3(1.0).add(max(cS, vec3(0.0))));
      const mn = min(tC, min(min(tE, tW), min(tN, tS)));
      const mx = max(tC, max(max(tE, tW), max(tN, tS)));
      const casAmp = sqrt(clamp(min(mn, vec3(1.0).sub(mx)).div(max(mx, vec3(1e-4))), vec3(0.0), vec3(1.0)));
      const wCas = casAmp.mul(uSharp.mul(0.26)).mul(float(1.0).sub(bl));
      const tNb = tE.add(tW).add(tN).add(tS);
      const sharpTone = clamp(tC.sub(tNb.mul(wCas)).div(max(vec3(1.0).sub(wCas.mul(4.0)), vec3(0.35))), vec3(0.0), vec3(0.999));
      c.assign(max(sharpTone.div(vec3(1.0).sub(sharpTone)), vec3(0.0)));
    }).Else(() => {
      c.assign(max(c.add(clamp(c.sub(nb).div(vec3(1.0).add(nb)), vec3(-0.25), vec3(0.25)).mul(uSharp).mul(float(1.0).sub(bl)).mul(vec3(1.0).add(c))), vec3(0.0)));
    });

    // AAA 半解析 GTAO 接觸環境光遮蔽合成（高發光體自動免受遮蔽，保護恆星、霓虹、熔岩與爆炸火光）
    when(has.near, uAOOn.greaterThan(0.5), () => {
      const aoVal = tAO.sample(toRT(uv)).level(0.0).r;
      const lum = max(c.r, max(c.g, c.b));
      const emissiveGuard = float(1.0).div(float(1.0).add(lum.mul(lum).mul(0.95)));
      c.mulAssign(mix(float(1.0), aoVal, emissiveGuard));
    });

    // 自動曝光讀值提前：避免夜面自動增亮（最高 1.45×）把寬銀幕變形光暈與聖光放大成過曝白霧
    const meterVal = tE.sample(vec2(0.5, 0.5)).level(0.0).r;
    const safeMeter = select(meterVal.greaterThan(0.1).and(meterVal.lessThan(4.0)), meterVal, float(1.0));
    const expoMul = uExpo.mul(uDim).mul(mix(1.0, safeMeter, uAd));
    const flareGuard = float(1.0).div(max(expoMul, float(1.0)));

    // 疊加光暈 + 碎玻璃邊光 + B1 3D 體積星雲與霧海 + A3 體積丁達爾光柱 + A4 電影級水平變形耀斑
    const bloomSample = bloomTexNode.sample(toRT(uv)).level(0.0).rgb;
    const bloomK = uBloom.mul(mix(float(1.0), min(flareGuard.mul(0.76).add(0.12), float(0.78)), uAAA));
    c.addAssign(bloomSample.mul(bloomK).mul(core).add(vec3(0.55, 0.8, 1.15).mul(rim)));
    If(uVolOn.greaterThan(0.5), () => {
      c.addAssign(tVol.sample(toRT(uv)).level(0.0).rgb.mul(flareGuard).mul(core));
    });
    when(has.near, uRaysOn.greaterThan(0.5), () => {
      // 4 點旋轉交叉雙線性濾波：完全融化半解析丁達爾光柱的 IGN 抖動點陣，避免 CAS 銳化出太陽周圍圓盤網格
      const rOffA = vec2(uPx.x.mul(1.8), uPx.y.mul(0.9));
      const rOffB = vec2(uPx.x.mul(-0.9), uPx.y.mul(1.8));
      const raysSmooth = tRays
        .sample(toRT(uv.add(rOffA)))
        .level(0.0)
        .rgb.add(tRays.sample(toRT(uv.sub(rOffA))).level(0.0).rgb)
        .add(tRays.sample(toRT(uv.add(rOffB))).level(0.0).rgb)
        .add(tRays.sample(toRT(uv.sub(rOffB))).level(0.0).rgb)
        .mul(0.25);
      c.addAssign(raysSmooth.mul(0.68).mul(flareGuard).mul(core));
    });
    If(uAnaOn.greaterThan(0.5), () => {
      c.addAssign(tAna.sample(toRT(uv)).level(0.0).rgb.mul(uBloom.mul(0.28).add(0.14)).mul(flareGuard).mul(core));
    });
    // D4 半解析螢幕空間反射合成（火光／雷射／切割環／日光倒映於海面、機甲與座艙）
    when(has.near, uSSROn.greaterThan(0.5), () => {
      c.addAssign(tSSR.sample(toRT(uv)).level(0.0).rgb.mul(0.42).mul(flareGuard).mul(core));
    });
    // Phase 2E #2：半解析螢幕空間全域光照間接反彈（高發光體自動豁免，防止火焰／太陽二次增亮）
    when(has.near, uSSGIOn.greaterThan(0.5), () => {
      const lC = max(c.r, max(c.g, c.b));
      const giGuard = float(1.0).div(float(1.0).add(lC.mul(lC).mul(0.85)));
      c.addAssign(tSSGI.sample(toRT(uv)).level(0.0).rgb.mul(0.38).mul(giGuard).mul(flareGuard).mul(core));
    });
    // Phase 2E #1：光學鏡頭微塵（僅於強光／太陽／爆炸光暈掃過處浮現）
    If(uDirtOn.greaterThan(0.5).and(uAAA.greaterThan(0.5)), () => {
      const dirt = tLensDirt.sample(toRT(uv)).level(0.0).rgb;
      c.addAssign(dirt.mul(bloomSample).mul(0.34).mul(flareGuard).mul(core));
    });

    // 套用自動曝光適應
    c.mulAssign(expoMul);

    // 蓄力暗角壓暗
    when(has.shock, uHush.z.greaterThan(0.0), () => {
      c.mulAssign(mix(vec3(1.0), vec3(0.24, 0.29, 0.38), uHush.z.mul(smoothstep(0.07, 0.45, length(vUv.sub(uHush.xy).mul(A))))));
    });

    // 全域閃光
    const v = vUv.sub(0.5);
    const qF = dot(v.mul(A), v.mul(A));
    if (has.shock) c.mulAssign(vec3(1.0).add(uFlash.mul(1.15)));
    if (has.shock) c.addAssign(uFlash.mul(float(0.1).add(exp(qF.mul(-9.0)).mul(0.95)).add(max(max(uFlash.r, uFlash.g).sub(0.55), 0.0).mul(3.0))));

    // AgX 色調曲線 + 鏡頭暗角 + 對比與飽和
    c.assign(agxToneMap(c).mul(float(1.0).sub(dot(v, v).mul(mix(0.27, 0.34, uLook)))));
    c.assign(clamp(c.sub(0.42).mul(uGrade.x).add(0.42), vec3(0.0), vec3(1.0)));
    c.assign(clamp(mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, uGrade.y), vec3(0.0), vec3(1.0)));

    // A4 電影級深空高反差調色（暗部壓黑 Toe Compression + 電影冷暗/暖亮分離調色 Split Toning + 選擇性自然飽和度）
    // 預設關（?look=film 打開）：它疊在原版調好的 AgX 上，會把天空染藍、雲染黃
    when(has.near, uLook.greaterThan(0.5), () => {
      const l0 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // 深邃太空暗部壓實，同時保持高光區絲滑通透
      const toe = mix(float(0.82), float(1.04), smoothstep(0.02, 0.42, l0));
      const cToe = clamp(c.mul(toe), vec3(0.0), vec3(1.0));
      // 電影冷暗（鈷青）與暖亮（象牙金）分離調色
      const shadowTint = vec3(0.94, 0.985, 1.075);
      const hiTint = vec3(1.045, 1.01, 0.955);
      const graded = cToe.mul(mix(shadowTint, hiTint, smoothstep(0.18, 0.78, l0)));
      // 選擇性自然鮮豔度（低飽和處微幅提鮮，已高飽和的火焰/霓虹不溢出）
      const mx = max(graded.r, max(graded.g, graded.b));
      const mn = min(graded.r, min(graded.g, graded.b));
      const sat = mx.sub(mn);
      const vib = float(1.0).add(float(1.0).sub(sat).mul(0.16));
      const lg = dot(graded, vec3(0.2126, 0.7152, 0.0722));
      const cVib = clamp(mix(vec3(lg), graded, vib), vec3(0.0), vec3(1.0));
      // 細緻電影微粒（暗部與中灰處微幅有機顆粒，消除漸層色帶）
      const grain = fract(sin(dot(screenCoordinate.xy.add(uTime.mul(13.7)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
      const grainMask = float(1.0).sub(smoothstep(0.45, 0.95, lg)).mul(0.011);
      const cPreLut = clamp(cVib.add(grain.mul(grainMask)), vec3(0.0), vec3(1.0)).toVar();
      // Phase 2E #1：32³ Kodak/Interstellar 電影 3D LUT 色彩映射（純黑保留、冷暗暖亮柔和高光肩部）
      If(uLutOn.greaterThan(0.5), () => {
        const uvw = vec3(float(0.5 / 32.0)).add(cPreLut.mul(float(31.0 / 32.0)));
        const lutCol = tLut3D.sample(uvw).level(0.0).rgb;
        c.assign(mix(cPreLut, lutCol, float(0.52)));
      }).Else(() => {
        c.assign(cPreLut);
      });
    });

    // 黑白閃（滿三段蓄力命中瞬間的兩格極端過曝／剪影）
    when(has.shock, uInk.z.greaterThan(0.5), () => {
      const r = length(vUv.sub(uInk.xy).mul(A)).div(sqrt(min(uAsp, 1.0)));
      const V0 = dot(sceneTexNode.sample(toRT(vUv)).level(0.0).rgb, vec3(0.3, 0.59, 0.11));
      const M = float(0.0).toVar();
      for (let i = 0; i < 6; i++) {
        const g = i * 1.0472 + 0.4;
        const sv = sceneTexNode.sample(toRT(vUv.add(vec2(Math.cos(g), Math.sin(g)).div(A).mul(0.0022)))).level(0.0).rgb;
        M.addAssign(min(dot(sv, vec3(0.3, 0.59, 0.11)), 3.0));
      }
      const V = min(mix(min(V0, 3.0), M.div(6.0), 0.6), M.mul(0.3));
      const burn = exp(r.mul(r).mul(-90.0)).mul(1.6).add(exp(r.mul(-7.0)).mul(0.5));
      const g = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233)).add(uInk.w)).mul(43758.5453)).sub(0.5);
      const f = select(
        uInk.z.lessThan(1.5),
        smoothstep(0.36, 0.74, V.mul(float(0.16).add(exp(r.mul(-3.4)))).add(burn)),
        max(float(1.0).sub(smoothstep(0.022, 0.085, V)), smoothstep(0.35, 1.05, burn)),
      );
      c.assign(vec3(clamp(f.add(g.mul(0.05)), 0.0, 1.0)).mul(vec3(0.985, 0.995, 1.0)));
    });

    // 即時前後分割對比模式（?compare=1 或按 \ 鍵：左半原版 1:1 WebGPU，右半 AAA 次世代 WebGPU）
    when(has.shock, uSplit.greaterThan(0.005).and(uSplit.lessThan(0.995)), () => {
      const cmpCol = tCmp.sample(toRT(vUv)).level(0.0).rgb;
      const onLeft = step(vUv.x, uSplit);
      const lineDist = abs(vUv.x.sub(uSplit));
      const divider = smoothstep(uPx.x.mul(2.2), float(0.0), lineDist);
      c.assign(mix(mix(c, cmpCol, onLeft), vec3(0.55, 0.92, 1.0), divider));
    });

    // 降解析度放大模式：將亮度放進 alpha 給 upscale 使用；否則加微弱螢幕抖動防色帶
    const dither = fract(sin(dot(screenCoordinate.xy.add(uTime), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).div(160.0);
    return select(
      uOut.greaterThan(0.5),
      vec4(c, dot(c, vec3(0.299, 0.587, 0.114))),
      vec4(c.add(dither), 1.0),
    );
  })();
}

/** 3. 邊緣導向自適應放大（upscale.frag，於 post.big 時把 post.ldr 放大至螢幕原生解析度） */
export function createUpscaleMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uSz = refU(U.uSz, 'vec2');
  const uPx = refU(U.uPx, 'vec2');
  const uTime = refU(U.uTime, 'float');

  const frag = Fn(() => {
    const vUv = passUV();
    const pp = vUv.mul(uSz).sub(0.5);
    const ip = floor(pp);
    const f = pp.sub(ip);
    const b = ip.add(0.5).mul(uPx);
    const T = (x: number, y: number) => t.sample(b.add(vec2(x, y).mul(uPx))).level(0.0);

    const F = T(0, 0);
    const G = T(1, 0);
    const J = T(0, 1);
    const K = T(1, 1);
    const lo = min(min(F.a, G.a), min(J.a, K.a));
    const hi = max(max(F.a, G.a), max(J.a, K.a));
    const c = mix(mix(F.rgb, G.rgb, f.x), mix(J.rgb, K.rgb, f.x), f.y).toVar();

    If(hi.sub(lo).greaterThan(0.02), () => {
      const B = T(0, -1);
      const C = T(1, -1);
      const E = T(-1, 0);
      const H = T(2, 0);
      const I = T(-1, 1);
      const L = T(2, 1);
      const N = T(0, 2);
      const O = T(1, 2);
      const omfx = float(1.0).sub(f.x);
      const omfy = float(1.0).sub(f.y);
      const g0 = vec2(G.a.sub(E.a), J.a.sub(B.a))
        .mul(omfx)
        .mul(omfy)
        .add(vec2(H.a.sub(F.a), K.a.sub(C.a)).mul(f.x).mul(omfy))
        .add(vec2(K.a.sub(I.a), N.a.sub(F.a)).mul(omfx).mul(f.y))
        .add(vec2(L.a.sub(J.a), O.a.sub(G.a)).mul(f.x).mul(f.y));
      const l = length(g0);
      const k0 = clamp(l.div(hi.sub(lo).add(0.02)), 0.0, 1.0);
      const k = k0.mul(k0);
      const g = select(l.greaterThan(1e-4), g0.div(l), vec2(1.0, 0.0));
      const z = vec2(float(1.0).add(float(1.0).div(max(abs(g.x), abs(g.y))).sub(1.0).mul(k)), float(1.0).sub(k.mul(0.5)));
      const lob = float(0.5).sub(k.mul(0.29));
      const cut = float(1.0).div(lob);
      const W = float(0.0).toVar();
      const s = vec3(0.0).toVar();
      const gPerp = vec2(g.y.negate(), g.x);

      const taps: [any, number, number][] = [
        [F, 0, 0], [G, 1, 0], [J, 0, 1], [K, 1, 1],
        [B, 0, -1], [C, 1, -1], [E, -1, 0], [H, 2, 0],
        [I, -1, 1], [L, 2, 1], [N, 0, 2], [O, 1, 2],
      ];
      for (const [P, ux, vy] of taps) {
        const o0 = vec2(ux, vy).sub(f);
        const o = vec2(dot(o0, g), dot(o0, gPerp)).mul(z);
        const d = min(dot(o, o), cut);
        const u = d.mul(0.4).sub(1.0);
        const v0 = lob.mul(d).sub(1.0);
        const u2 = u.mul(u).mul(1.5625).sub(0.5625);
        const v = u2.mul(v0).mul(v0);
        s.addAssign(P.rgb.mul(v));
        W.addAssign(v);
      }
      c.assign(clamp(s.div(W), min(min(F.rgb, G.rgb), min(J.rgb, K.rgb)), max(max(F.rgb, G.rgb), max(J.rgb, K.rgb))));
    });

    const dither = fract(sin(dot(screenCoordinate.xy.add(uTime), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).div(160.0);
    return vec4(c.add(dither), 1.0);
  });

  return makePassMat(frag(), U);
}
