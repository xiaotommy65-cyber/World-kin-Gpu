/* ───────────── 立體城市／衛星／軌道浮塢／逆光碎石薄霧／彗星／小行星帶（M2-2 TSL 轉譯） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { aaaU } from '../../js/aaa';
import { NL, NW } from '../../js/glsl';
import { makeNodeMat, refArr, refTex2D, refU } from '../helpers';
import { sampleSpaceIBL } from '../craft/ibl';
import { fbm, h31, h33, vn } from '../lib/noise';
import { hot } from '../lib/ramp';
import { AIR_H, bindPlanetU } from './air';

const {
  Fn,
  If,
  Loop,
  Break,
  Discard,
  float,
  int,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  ceil,
  fract,
  abs,
  sign,
  sqrt,
  pow,
  exp,
  exp2,
  log2,
  sin,
  cos,
  acos,
  atan,
  dot,
  cross,
  reflect,
  length,
  distance,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  BRDF_EON,
  dFdx,
  dFdy,
  fwidth,
  attribute,
  storage,
  uv,
  positionLocal,
  normalLocal,
  instanceIndex,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  modelWorldMatrix,
  screenCoordinate,
  varying,
} = TSL as any;

const GLOW_OPTS = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

const mulTransposeMat3 = (m: any, v: any) =>
  vec3(dot(m.element(0), v), dot(m.element(1), v), dot(m.element(2), v));

/** 1. 立體城市（city.vert + city.frag；可選掛載 D7 GPU Compute 視錐／地平線剔除 StorageBuffer） */
export function createCityMat(
  U: Record<string, any>,
  gpuHandle?: { count: number; sA: any; sB: any; sC: any; sVis: any } | null,
) {
  const ctx = bindPlanetU(U);
  const uRise = refU(U.uRise, 'float');
  const uGrow = refU(U.uGrow, 'float');
  const uStorey = refU(U.uStorey, 'float');
  const uPx = refU(U.uPx, 'float');
  const uToneA = refU(U.uToneA, 'vec3');
  const uToneB = refU(U.uToneB, 'vec3');
  const uAAA = refU(aaaU.uAAA, 'float');
  const uIBL = refU(aaaU.uIBL, 'float');
  const tIBL = refTex2D(aaaU.tIBL);
  const uXLA = refArr(aaaU.uXLA, 'vec4');
  const uXLB = refArr(aaaU.uXLB, 'vec3');
  const uXLCount = refU(aaaU.uXLCount, 'float');

  const sA = gpuHandle ? storage(gpuHandle.sA, 'vec4', gpuHandle.count) : null;
  const sB = gpuHandle ? storage(gpuHandle.sB, 'vec4', gpuHandle.count) : null;
  const sC = gpuHandle ? storage(gpuHandle.sC, 'vec4', gpuHandle.count) : null;
  const sVis = gpuHandle ? storage(gpuHandle.sVis, 'float', gpuHandle.count) : null;

  const iA = gpuHandle ? sA.element(instanceIndex) : attribute('iA', 'vec4');
  const iB = gpuHandle ? sB.element(instanceIndex) : attribute('iB', 'vec4');
  const iC = gpuHandle ? sC.element(instanceIndex) : attribute('iC', 'vec4');
  const aN = attribute('aN', 'vec3');

  const vP = varying(vec3(0.0), 'vCtP');
  const vN = varying(vec3(0.0), 'vCtN');
  const vUp = varying(vec3(0.0), 'vCtUp');
  const vF = varying(vec4(0.0), 'vCtF');
  const vK = varying(vec4(0.0), 'vCtK');
  const vE = varying(vec3(0.0), 'vCtE');

  const at = (p: any) =>
    vec2(fract(atan(p.z, p.x.negate()).div(6.2831853)), float(1.0).sub(acos(clamp(p.y, -1.0, 1.0)).div(3.14159265)));

  const vert = Fn(() => {
    // D7 GPU Compute 剔除快徑：被視錐或地平線遮擋的建築直接秒裁，跳過全部矩陣與傷痕貼圖查詢
    const gpuClip = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const doVert = () => {
    const P = positionLocal;
    const sk = floor(iC.y.add(0.001));
    const sd = iC.y.sub(sk).div(0.98);
    const outP = vec3(0.0).toVar();
    vE.assign(vec3(0.0));

    If(sk.greaterThan(6.5), () => {
      const t0 = fract(iA.w.add(ctx.uTime.mul(iC.z)));
      const t = select(sd.greaterThan(0.5), float(1.0).sub(t0), t0);
      const q = t.mul(iB.w);
      const u = iA.xyz.mul(cos(q)).add(iB.xyz.mul(sin(q)));
      const f = iB.xyz.mul(cos(q)).sub(iA.xyz.mul(sin(q))).mul(select(sd.greaterThan(0.5), float(-1.0), float(1.0)));
      const s = cross(f, u);
      const c = u
        .mul(float(1.004).add(iC.x.mul(smoothstep(0.0, 0.07, t)).mul(smoothstep(1.0, 0.93, t))))
        .add(s.mul(abs(iC.w)).mul(float(1.0).add(step(0.0, iC.w))));
      const v = ctx.uCam.sub(c);
      const L = length(v);
      const z0 = max(uStorey.mul(0.32), L.mul(uPx).mul(0.62));
      const k = uStorey.mul(0.32).div(z0);
      const hide = ctx.dent(at(u)).b.greaterThan(0.25).or(u.y.greaterThan(ctx.uHeal)).or(dot(u, v).lessThan(-0.05));
      const z = select(hide, float(0.0), z0);
      outP.assign(c.add(f.mul(P.z).mul(3.6).add(s.mul(P.x)).add(u.mul(P.y.sub(0.5)).mul(0.8)).mul(z)));
      vP.assign(outP);
      vN.assign(u);
      vUp.assign(u);
      vF.assign(vec4(0.0));
      vK.assign(vec4(sk, sd, 0.0, 0.0));
      vE.assign(select(dot(f, v).greaterThan(0.0), vec3(1.0, 0.93, 0.8).mul(2.6), vec3(1.0, 0.13, 0.06).mul(1.7)).mul(mix(0.35, 1.0, k)));
    }).Else(() => {
      const n = iA.xyz;
      const u = at(n);
      const d = select(n.y.greaterThan(ctx.uHeal), vec3(0.0), ctx.dent(u));
      const s = max(length(n.xz), 1e-4);
      const E = vec3(n.z, 0.0, n.x.negate()).div(s);
      const N = cross(n, E);
      const cy = cos(iA.w);
      const sy = sin(iA.w);
      const X = E.mul(cy).sub(N.mul(sy));
      const Z = E.mul(sy).add(N.mul(cy));
      const hit = smoothstep(0.1, 0.55, max(d.r, d.g.mul(1.6)).add(sd.sub(0.5).mul(0.22)));
      const low = step(iC.w, -0.001);
      const rise = mix(1.0, uRise, low).mul(uGrow);
      const H = iB.z.mul(rise).mul(mix(1.0, float(0.1).add(fract(sd.mul(7.3)).mul(0.22)), hit));
      const y0 = iB.w.mul(rise).mul(float(1.0).sub(hit));
      const ln = iC.z.add(hit.mul(fract(sd.mul(13.7)).sub(0.5)).mul(0.9)).toVar();
      If(ctx.uAny.z.greaterThan(0.5), () => {
        Loop(NW, ({ i }: any) => {
          If(float(i).greaterThanEqual(ctx.uAny.z), () => {
            Break();
          });
          const wb = ctx.uWB.element(i);
          If(wb.w.greaterThan(0.0), () => {
            const wa = ctx.uWA.element(i);
            const x = acos(clamp(dot(n, wa.xyz), -1.0, 1.0)).sub(wa.w).div(wb.w);
            ln.addAssign(exp(x.mul(x).negate()).mul(0.1).mul(min(length(wb.rgb), 2.0)).mul(fract(sd.mul(5.1)).sub(0.3)));
          });
        });
      });
      const gone = step(0.3, d.g).toVar();
      If(ctx.uAny.x.greaterThan(0.5), () => {
        Loop(8, ({ i }: any) => {
          If(float(i).greaterThanEqual(ctx.uAny.x), () => {
            Break();
          });
          const bo = ctx.uBore.element(i);
          If(bo.w.greaterThan(0.0).and(acos(clamp(abs(dot(n, bo.xyz)), -1.0, 1.0)).lessThan(bo.w.mul(1.1))), () => {
            gone.assign(1.0);
          });
        });
      });
      const tp = mix(1.0, iC.x, P.y);
      const sink = select(iB.w.lessThanEqual(0.0), float(0.0022), float(0.0));
      const q0 = vec3(P.x.mul(iB.x).mul(tp), P.y.mul(H.add(sink)).sub(sink), P.z.mul(iB.y).mul(tp));
      const cl = cos(ln);
      const sl = sin(ln);
      const q = select(gone.greaterThan(0.5).or(H.lessThanEqual(0.0)), vec3(0.0, -0.05, 0.0), vec3(q0.x.mul(cl).add(q0.y.mul(sl)), q0.y.mul(cl).sub(q0.x.mul(sl)), q0.z));
      const g = float(1.0).add(ctx.lift(u)).sub(d.g.mul(0.05));
      const vp = n.mul(g.add(y0).add(q.y)).add(X.mul(q.x)).add(Z.mul(q.z)).toVar();
      Loop(3, ({ i }: any) => {
        const bh = ctx.uBH.element(i);
        If(bh.w.greaterThan(0.0), () => {
          const b = bh.xyz.sub(vp);
          const l = length(b);
          vp.addAssign(b.div(max(l, 1e-5)).mul(bh.w).mul(0.075).mul(exp(l.mul(l).negate().mul(9.0))));
        });
      });
      outP.assign(vp);
      vP.assign(vp);
      const bat = float(1.0).sub(iC.x).mul(abs(aN.x).mul(iB.x).add(abs(aN.z).mul(iB.y))).mul(0.5).div(max(iB.z, 1e-5));
      const m0 = normalize(vec3(aN.x, aN.y.add(select(aN.y.greaterThan(0.5), float(0.0), bat)), aN.z));
      const m = vec3(m0.x.mul(cl).add(m0.y.mul(sl)), m0.y.mul(cl).sub(m0.x.mul(sl)), m0.z);
      vN.assign(X.mul(m.x).add(n.mul(m.y)).add(Z.mul(m.z)));
      vUp.assign(n);
      vF.assign(
        vec4(
          vec2(
            select(aN.y.greaterThan(0.5), P.x.mul(iB.x), select(abs(aN.x).greaterThan(0.5), P.z.mul(iB.y), P.x.mul(iB.x))),
            select(aN.y.greaterThan(0.5), P.z.mul(iB.y), P.y.mul(H).add(y0)),
          ).div(uStorey),
          P.y,
          y0.add(P.y.mul(H)).div(uStorey),
        ),
      );
      vK.assign(vec4(sk, sd, abs(iC.w), max(hit, smoothstep(0.05, 0.4, d.b))));
      const ex = ctx.glow(u).r.mul(step(n.y, ctx.uHeal)).toVar();
      If(ctx.uAny.y.greaterThan(0.5).and(n.y.lessThanEqual(ctx.uHeal)), () => {
        Loop(6, ({ i }: any) => {
          If(float(i).greaterThanEqual(ctx.uAny.y), () => {
            Break();
          });
          const fz = ctx.uFz.element(i);
          If(fz.w.greaterThan(0.0).and(acos(clamp(dot(n, fz.xyz), -1.0, 1.0)).lessThan(fz.w.sub(0.035))), () => {
            ex.assign(-1.0);
          });
        });
      });
      vE.assign(vec3(ex, aN.y, max(iB.x, iB.y).mul(0.5).div(uStorey)));
    });

    gpuClip.assign(cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(outP, 1.0)));
    };
    if (gpuHandle && sVis) {
      If(sVis.element(instanceIndex).greaterThan(0.5), doVert);
    } else {
      doVert();
    }
    return gpuClip;
  })();

  const h1: any = Fn(([p]: any) => {
    const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
    q.addAssign(dot(q, q.yzx.add(33.33)));
    return fract(q.x.add(q.y).mul(q.z));
  });

  const frag = Fn(() => {
    // 預先於統一控制流計算導數（WGSL 規範）
    const fl = vec2(0.34, 0.42);
    const w = vF.xy.div(fl);
    const px = max(length(dFdx(w)), length(dFdy(w)));
    const near = smoothstep(0.85, 0.3, px);
    const mid = smoothstep(1.9, 0.8, px);

    const at = ctx.skySample(vUp).mul(mix(1.0, 0.55, clamp(length(vP).sub(1.0).mul(22.0), 0.0, 1.0)));
    const k = vK.x;
    const sd = vK.y;
    const out = vec3(0.0).toVar();

    If(k.greaterThan(6.5), () => {
      // B4 AAA 飛車光軌提亮：暖金車頭燈與熾紅尾燈在都市峽谷中更清晰流動
      const carBoost = mix(float(1.0), float(1.55), uAAA);
      out.assign(vE.mul(carBoost).mul(float(1.0).sub(at.a)).add(at.rgb));
    }).Else(() => {
      const N = normalize(vN);
      const V = normalize(ctx.uCam.sub(vP));
      const top = step(0.5, vE.y);
      const up = dot(vUp, ctx.uSun);
      const day = smoothstep(-0.06, 0.16, up);
      const night = smoothstep(0.16, -0.1, up);
      const live = float(1.0).sub(vK.w);
      const al = mix(uToneA, uToneB, float(0.18).add(fract(sd.mul(3.7)).mul(0.8))).toVar();
      const e = vec3(0.0).toVar();
      const gls = float(0.0).toVar();
      const open = float(0.0).toVar();

      If(k.lessThan(0.5), () => {
        al.mulAssign(float(0.62).add(fract(sd.mul(13.1)).mul(0.6)));
        open.assign(1.0);
      }).ElseIf(k.lessThan(1.5), () => {
        al.assign(mix(vec3(0.03, 0.04, 0.05), uToneB.mul(0.45), fract(sd.mul(9.1)).mul(0.35)));
        gls.assign(1.0);
        open.assign(1.0);
      }).ElseIf(k.lessThan(2.5), () => {
        al.assign(mix(uToneA.mul(1.3), vec3(0.13, 0.135, 0.14), 0.5));
      }).ElseIf(k.lessThan(3.5), () => {
        al.assign(mix(vec3(0.03, 0.062, 0.026), vec3(0.085, 0.105, 0.045), h1(floor(vF.xy.mul(1.7)))));
      }).ElseIf(k.lessThan(4.5), () => {
        e.assign(vec3(0.8, 0.92, 1.0).mul(float(0.35).add(night.mul(1.5))).mul(live));
      }).ElseIf(k.lessThan(5.5), () => {
        al.assign(mix(uToneB.mul(0.8), vec3(0.16), 0.4));
      }).Else(() => {
        e.assign(hot(float(0.62).add(sin(ctx.uTime.mul(1.7).add(sd.mul(40.0))).mul(0.18)).add(sin(ctx.uTime.mul(4.1).add(vF.x)).mul(0.12))).mul(live).mul(1.5));
      });

      If(top.lessThan(0.5).and(open.greaterThan(0.5)), () => {
        const c = floor(w);
        const f = fract(w);
        const s0 = floor(sd.mul(311.0));
        const fr = step(0.16, f.x).mul(step(f.x, 0.86)).mul(step(0.26, f.y)).mul(step(f.y, 0.84));
        const fly = h1(vec2(c.y, floor(w.x.div(11.0).add(sd.mul(7.0)))).add(s0));
        const flo = fly.mul(fly).mul(1.9);
        const on = step(float(1.0).sub(vK.z.mul(float(0.25).add(flo))), h1(c.add(s0.mul(1.7))));
        const band = step(0.9, h1(vec2(floor(c.y.div(7.0)), s0)));
        const a0 = mix(vK.z.mul(mix(0.24, flo.mul(0.5), mid)), fr.mul(on).mul(float(0.6).add(flo.mul(0.6))), near);
        al.mulAssign(
          mix(
            mix(0.72, mix(0.86, mix(0.55, 1.05, step(0.42, abs(fract(w.x.div(6.0).add(sd.mul(3.0))).sub(0.5)))), step(0.4, fract(sd.mul(5.7)))), mid),
            mix(1.1, select(gls.greaterThan(0.5), float(0.7), float(0.3)), fr),
            near,
          ),
        );
        al.mulAssign(float(1.0).sub(band.mul(mid).mul(0.35)));
        const cool = step(0.62, fract(sd.mul(17.3)));
        const lc = mix(ctx.uCity, vec3(0.8, 0.9, 1.0), cool.mul(0.6)).mul(float(0.55).add(h1(c.add(s0)).mul(0.9).mul(near)).add(float(1.0).sub(near).mul(0.45)));
        const a = a0.mul(mix(0.1, 1.7, pow(fract(sd.mul(29.3)), 2.2))).mul(mix(0.75, 1.5, vF.z.mul(vF.z)));
        // B4 AAA 強化白晝／暮色摩天樓室內與全息燈光對比，避免白晝高樓一片死黑
        const winDay = mix(float(0.05), float(0.24), uAAA);
        e.addAssign(lc.mul(a).mul(float(1.0).sub(band.mul(0.8))).mul(live).mul(night.mul(1.55).add(winDay)));
        // B4 建築垂直發光脊線（電青／琥珀雙色邊角導引光條，拉出超巨構建築尺度與科技層次）
        const rim = smoothstep(0.42, 0.14, vE.z.sub(abs(vF.x))).mul(step(mix(0.72, 0.56, uAAA), fract(sd.mul(23.7)))).mul(gls);
        const spineCol = mix(vec3(0.22, 0.86, 1.35), vec3(1.45, 0.72, 0.25), step(0.68, fract(sd.mul(41.3))));
        const spineVis = mix(night.mul(0.9), night.mul(1.35).add(day.mul(0.42)), uAAA);
        e.addAssign(mix(vec3(0.7, 0.86, 1.0), spineCol, uAAA).mul(rim).mul(live).mul(spineVis));
      }).ElseIf(top.greaterThan(0.5).and(k.lessThan(3.0)), () => {
        const r = vF.xy;
        al.mulAssign(float(0.8).add(h1(floor(r.mul(1.1)).add(floor(sd.mul(97.0)))).mul(0.35)));
        al.mulAssign(float(1.0).sub(step(0.8, h1(floor(r.mul(2.3)).add(7.0))).mul(near).mul(0.4)));
      });

      If(k.greaterThan(4.5).and(k.lessThan(5.5)).and(top.greaterThan(0.5)), () => {
        const q = fract(length(vF.xy).mul(0.42));
        e.addAssign(ctx.uCity.mul(smoothstep(0.1, 0.0, abs(q.sub(0.5)))).mul(float(0.18).add(uAAA.mul(0.22)).add(night.mul(1.2))).mul(live));
      });
      // B4 高塔頂部脈衝赤紅航空警戒燈海（HDR 峰值觸發細銳變形紅光，極具《銀翼殺手》天際線標誌感）
      If(k.greaterThan(1.5).and(k.lessThan(2.5)).and(vF.z.greaterThan(mix(0.9, 0.86, uAAA))).and(vE.z.lessThan(0.75)).and(sd.greaterThan(mix(0.35, 0.22, uAAA))), () => {
        const pulse = step(0.72, fract(ctx.uTime.mul(0.55).add(sd.mul(9.0))));
        const beaconPow = mix(float(0.25).add(pulse.mul(2.0)), float(0.65).add(pulse.mul(3.4)), uAAA);
        e.addAssign(vec3(1.0, 0.12, 0.06).mul(beaconPow).mul(live));
      });

      al.assign(mix(al, vec3(0.02, 0.017, 0.016).mul(float(0.6).add(sd)), vK.w.mul(0.85)));
      const fz = max(vE.x.negate(), 0.0);
      al.assign(mix(al, vec3(0.3, 0.44, 0.54).mul(float(0.6).add(sd.mul(0.6))), fz.mul(float(0.45).add(top.mul(0.4)))));
      // AAA 強化都市峽谷垂直遮蔽＋玻璃帷幕真實 HDRI 反射＋街谷暖光與建築立體感
      const ao = mix(mix(0.3, 0.08, uAAA), 1.0, smoothstep(-1.0, mix(7.0, 10.0, uAAA), vF.w));
      const sh = mix(smoothstep(-2.0, 3.0, vF.w.sub(float(9.0).mul(float(1.0).sub(smoothstep(0.0, 0.75, up))))), 1.0, mix(0.12, 0.05, uAAA));
      const nd = max(dot(N, ctx.uSun), 0.0);
      const sunc = mix(vec3(1.5, 0.55, 0.2), vec3(1.55, 1.45, 1.32), smoothstep(-0.02, 0.35, up)).mul(ctx.uSunC);
      const skyl = ctx.tAir.sample(ctx.airUV(float(1.0), up)).level(0.0).rgb.mul(ctx.airB()).mul(AIR_H * 3.2).mul(ctx.uSunC);
      const R = reflect(V.negate(), N);
      const c = al
        .mul(
          sunc
            .mul(nd)
            .mul(day)
            .mul(sh)
            .mul(mix(1.9, 2.35, uAAA))
            .add(vec3(0.013, 0.017, 0.026).mul(mix(2.0, 0.85, uAAA)).add(skyl.mul(mix(1.0, 1.15, uAAA))).mul(float(0.62).add(dot(N, vUp).mul(0.38))).mul(ao))
            .add(vec3(0.05).mul(day).mul(ao).mul(ctx.uSunC)),
        )
        .toVar();
      const edge = pow(max(float(1.0).sub(max(dot(N, V), 0.0)), 0.0), 4.0);
      // 摩天樓玻璃帷幕即時反射動態太空 HDRI（映出天空星雲、大氣與日照亮邊）
      const cityIbl = min(sampleSpaceIBL(tIBL, R, mix(0.35, 0.12, gls)), vec3(2.2))
        .mul(gls.mul(0.75).add(0.15))
        .mul(float(0.2).add(edge.mul(1.1)))
        .mul(ao)
        .mul(float(1.0).sub(vK.w))
        .mul(uAAA)
        .mul(uIBL);
      c.addAssign(
        fz
          .mul(vec3(0.012, 0.03, 0.045))
          .add(cityIbl)
          .add(
            gls
              .mul(0.8)
              .add(0.2)
              .mul(
                skyl
                  .mul(float(0.1).add(edge.mul(0.7)))
                  .mul(ao)
                  .add(sunc.mul(pow(max(dot(R, ctx.uSun), 0.0), 60.0)).mul(day).mul(sh).mul(float(0.25).add(gls.mul(mix(1.1, 1.75, uAAA)))).mul(float(1.0).sub(vK.w))),
              ),
          ),
      );
      // B4 AAA 街谷暖橘與冷電青霓虹地底上衝泛光（從摩天樓底層縫隙升起，拉出強烈的《銀翼殺手》空間縱深）
      const canyonGlow = mix(vec3(1.15, 0.52, 0.18), vec3(0.16, 0.72, 1.15), step(0.52, fract(sd.mul(17.3))))
        .mul(exp(max(vF.w, 0.0).mul(-0.22)))
        .mul(float(0.16).add(night.mul(0.34)))
        .mul(live)
        .mul(uAAA);
      c.addAssign(canyonGlow);
      // 強化都市燈火立體對比
      e.mulAssign(mix(1.0, 1.55, uAAA));
      c.addAssign(
        al
          .mul(ctx.uCity)
          .mul(night)
          .mul(live)
          .mul(select(top.greaterThan(0.5), float(0.3).add(exp(max(vF.w, 0.0).negate().mul(0.2)).mul(0.25)), exp(max(vF.w, 0.0).negate().mul(0.35)).mul(2.3).add(0.12))),
      );
      If(ctx.uAny.w.greaterThan(0.5), () => {
        Loop(NL, ({ i }: any) => {
          If(float(i).greaterThanEqual(ctx.uAny.w), () => {
            Break();
          });
          const lb = ctx.uLB.element(i);
          If(lb.r.add(lb.b).greaterThan(0.0), () => {
            const la = ctx.uLA.element(i);
            const L = la.xyz.sub(vP);
            const q = dot(L, L);
            c.addAssign(al.add(0.02).mul(lb).mul(float(0.25).add(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0).mul(0.75))).div(float(1.0).add(q.mul(la.w))));
          });
        });
      });
      If(uAAA.greaterThan(0.5).and(uXLCount.greaterThan(0.5)), () => {
        Loop(24, ({ i }: any) => {
          If(float(i).greaterThanEqual(uXLCount), () => {
            Break();
          });
          const lb = uXLB.element(i);
          If(lb.r.add(lb.g).add(lb.b).greaterThan(0.001), () => {
            const la = uXLA.element(i);
            const L = la.xyz.sub(vP);
            const q = dot(L, L);
            c.addAssign(al.add(0.02).mul(lb).mul(0.52).mul(float(0.25).add(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0).mul(0.75))).div(float(1.0).add(q.mul(la.w))));
          });
        });
      });
      c.addAssign(e.add(hot(vE.x.mul(1.1)).mul(exp(max(vF.w, 0.0).negate().mul(0.45))).mul(step(0.02, vE.x))));
      // A3/B4 低軌大氣距離景深霧（克制深邃鈷藍景深，保持遠景摩天樓銳利與高反差不泛白）
      const camDist = length(ctx.uCam.sub(vP));
      const aerial = float(1.0).sub(exp(max(camDist.sub(0.14), 0.0).negate().mul(2.4))).mul(uAAA);
      const sunFwd = pow(max(dot(V.negate(), ctx.uSun), 0.0), 5.0);
      const hazeCol = mix(skyl.mul(0.22).add(vec3(0.012, 0.028, 0.072)), sunc.mul(0.38).add(vec3(0.12, 0.06, 0.02)), sunFwd.mul(day));
      const cHazed = mix(c, hazeCol, clamp(aerial.mul(0.42), 0.0, 0.45));
      out.assign(cHazed.mul(float(1.0).sub(at.a)).add(at.rgb));
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 2. 衛星（moon.vert + moon.frag） */
export function createMoonMat(U: Record<string, any>) {
  const tM = refTex2D(U.tM);
  const tG = refTex2D(U.tG);
  const uSh = refU(U.uSh, 'vec3');
  const uB0 = refU(U.uB0, 'vec3');
  const uB1 = refU(U.uB1, 'vec3');
  const uB2 = refU(U.uB2, 'vec3');
  const uSunW = refU(U.uSunW, 'vec3');
  const uV = refU(U.uV, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uC0 = refU(U.uC0, 'vec3');
  const uC1 = refU(U.uC1, 'vec3');
  const uFill = refU(U.uFill, 'vec3');
  const uFd = refU(U.uFd, 'vec3');
  const uRot = refU(U.uRot, 'mat3');
  const uOpen = refU(U.uOpen, 'float');
  const uRel = refU(U.uRel, 'float');
  const uT = refU(U.uT, 'float');
  const uLag = refU(U.uLag, 'float');
  const uR = refU(U.uR, 'float');
  const uHp = refU(U.uHp, 'float');
  const uDark = refU(U.uDark, 'float');
  const uHeat = refU(U.uHeat, 'float');
  const uNear = refU(U.uNear, 'float');
  const uFade = refU(U.uFade, 'float');
  const uSd = refArr(U.uSd, 'vec3');
  const uHit = refArr(U.uHit, 'vec4');

  const aS = attribute('aS', 'vec3');
  const aK = attribute('aK', 'vec2');
  const vUv = varying(vec2(0.0), 'vMnUv');
  const vO = varying(vec3(0.0), 'vMnO');
  const vS = varying(vec3(0.0), 'vMnS');
  const vV = varying(vec3(0.0), 'vMnV');
  const vU = varying(vec3(0.0), 'vMnU');
  const vP = varying(vec3(0.0), 'vMnP');
  const vI = varying(float(0.0), 'vMnI');

  const tw: any = Fn(([v, k, a]: any) => {
    const c = cos(a);
    return v.mul(c).add(cross(k, v).mul(sin(a))).add(k.mul(dot(k, v)).mul(float(1.0).sub(c)));
  });

  const vert = Fn(() => {
    const uUv = uv();
    vUv.assign(uUv);
    vO.assign(positionLocal);
    vI.assign(aK.x);
    const r = mix(float(1.0).add(tM.sample(uUv).level(1.0).a.sub(0.5).mul(uRel)), 0.42, aK.x);
    const a = uOpen.mul(aK.y.sub(0.5)).mul(5.0);
    const ax = normalize(aS.yzx.add(vec3(0.3, 0.1, 0.2)));
    const pv = aS.mul(0.7);
    const q0 = positionLocal.mul(uSh).mul(r);
    const q = tw(q0.sub(pv), ax, a).add(pv).add(aS.mul(uOpen).mul(float(0.3).add(aK.y.mul(0.8))));
    const s = max(uT.sub(uLag.mul(aK.y)), 0.0);
    const i = float(1.0).sub(s);
    const vp = uB0.mul(i.mul(i)).add(uB1.mul(2.0).mul(i).mul(s)).add(uB2.mul(s.mul(s))).add(uRot.mul(q).mul(uR));
    vP.assign(vp);
    vS.assign(tw(mulTransposeMat3(uRot, uSunW), ax, a.negate()));
    vV.assign(tw(mulTransposeMat3(uRot, cameraPosition.sub(vp)), ax, a.negate()));
    vU.assign(tw(mulTransposeMat3(uRot, uV), ax, a.negate()));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(vp, 1.0));
  })();

  const trlLocal = (p: any, qIn: any, fVal: any, ft: any) => {
    const w = p.mul(p).toVar();
    w.assign(w.mul(w));
    w.assign(w.mul(w));
    w.divAssign(w.x.add(w.y).add(w.z));
    w.assign(max(w.sub(0.05), 0.0));
    w.divAssign(w.x.add(w.y).add(w.z));
    const q = qIn.mul(fVal);
    const l = max(ft.add(log2(float(fVal))), 0.0);
    const a = vec4(0.5).toVar();
    const b = vec4(0.5).toVar();
    const c = vec4(0.5).toVar();
    If(w.x.greaterThan(0.0), () => {
      a.assign(tG.sample(q.yz).level(l));
    });
    If(w.y.greaterThan(0.0), () => {
      b.assign(tG.sample(q.zx.add(0.37)).level(l));
    });
    If(w.z.greaterThan(0.0), () => {
      c.assign(tG.sample(q.xy.add(0.71)).level(l));
    });
    const m = a.a.mul(w.x).add(b.a.mul(w.y)).add(c.a.mul(w.z));
    const gx = a.gb.sub(0.5).mul(w.x);
    const gy = b.gb.sub(0.5).mul(w.y);
    const gz = c.gb.sub(0.5).mul(w.z);
    return {
      v: vec4(vec3(gy.y.add(gz.x), gx.x.add(gz.y), gx.y.add(gy.x)).mul(20.0), a.r.mul(w.x).add(b.r.mul(w.y)).add(c.r.mul(w.z))),
      m,
    };
  };

  const frag = Fn(() => {
    // 預先於統一控制流內計算導數與 tM 取樣（WGSL 規範）
    const p = normalize(vO);
    const dxP = dFdx(p);
    const dyP = dFdy(p);
    const ft = log2(max(dot(dxP, dxP).mul(dot(dyP, dyP)), 1e-24)).mul(0.25).add(9.2);
    const mTex = tM.sample(vUv);

    If(uFade.lessThan(1.0).and(h31(floor(vec3(screenCoordinate.x, screenCoordinate.y, screenCoordinate.x))).greaterThan(uFade)), () => {
      Discard();
    });
    const S = normalize(vS);
    const V = normalize(vV);
    const far = mix(0.38, 1.0, smoothstep(0.25, 1.5, length(vV)));
    const out = vec3(0.0).toVar();

    If(vI.greaterThan(0.004), () => {
      const n = fbm(p.mul(7.0).add(vI.mul(3.0)), int(4));
      const k = abs(vn(p.mul(13.0).add(vI.mul(5.0))).sub(0.5));
      out.assign(
        uC1
          .mul(float(0.35).add(n))
          .mul(uSunC)
          .mul(float(0.1).add(max(dot(p, S), 0.0).mul(0.5)))
          .add(hot(vI.mul(0.62).sub(0.1).add(n.sub(0.5).mul(0.5)).add(smoothstep(0.1, 0.0, k).mul(vI).mul(0.3)).mul(uHeat).mul(far))),
      );
    }).Else(() => {
      const s = max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.05);
      const E = vec3(p.z, 0.0, p.x.negate()).div(s);
      const No = cross(p, E);
      const a1 = vn(p.mul(2.1).add(uC0.mul(9.0)));
      const a2 = vn(p.mul(5.3).add(4.0));
      const sea = smoothstep(0.46, 0.62, a1.mul(0.7).add(a2.mul(0.3)));
      const g = mTex.rg.sub(0.5).mul(2.0);
      const N = p.sub(E.mul(g.x).add(No.mul(g.y)).mul(float(1.0).sub(sea.mul(0.35)))).toVar();
      const al = mix(1.0, 0.56, sea).mul(float(0.62).add(mTex.b.mul(0.76))).toVar();
      const c = mix(uC0, uC1, clamp(a2.mul(1.5).sub(0.35), 0.0, 1.0));
      If(uNear.greaterThan(0.01), () => {
        const r1 = trlLocal(p, p, 3.1, ft);
        const r2 = trlLocal(p.zxy, p.zxy, 17.0, ft);
        const b = r1.v.xyz.mul(0.05).add(r2.v.xyz.yzx.mul(0.035));
        N.subAssign(b.sub(p.mul(dot(b, p))).mul(uNear));
        al.mulAssign(float(1.0).add(uNear.mul(r1.m.sub(0.5).mul(0.5).add(r2.m.sub(0.5).mul(0.7)))));
      });
      N.assign(normalize(N));
      const sd = dot(p, S);
      const nl0 = max(dot(N, S), 0.0);
      const nv = max(dot(N, V), 0.0);
      const nl = nl0.mul(mix(1.0, float(1.75).div(float(1.0).add(nv.div(max(nl0, 0.06)))), 0.55)).mul(smoothstep(-0.03, 0.1, sd));
      const sc = float(0.0).toVar();
      const ht = float(0.0).toVar();
      Loop(6, ({ i }: any) => {
        const h = uHit.element(i);
        If(h.w.greaterThan(0.0), () => {
          const x = distance(p, h.xyz).add(a2.sub(0.5).mul(0.1)).add(vn(p.mul(17.0)).sub(0.5).mul(0.05));
          sc.assign(max(sc, smoothstep(0.34, 0.1, x)));
          ht.assign(max(ht, smoothstep(min(h.w, 1.0).mul(0.17).add(0.02), 0.0, x).mul(h.w).mul(0.8)));
        });
      });
      al.mulAssign(float(1.0).sub(sc.mul(0.78)));
      const col = c
        .mul(al)
        .mul(uSunC.mul(nl).mul(1.55).mul(mix(vec3(0.05, 0.014, 0.008), vec3(1.0), uDark)).add(uFill.mul(max(dot(N, uFd), 0.0))).add(vec3(0.013, 0.017, 0.024)))
        .toVar();
      If(uHp.greaterThan(0.01), () => {
        const q = normalize(p.add(sin(p.yzx.mul(9.0).add(vec3(1.0, 2.0, 3.0))).mul(0.09)).add(sin(p.zxy.mul(21.0)).mul(0.05)));
        const d1 = float(-2.0).toVar();
        const d2 = float(-2.0).toVar();
        Loop(14, ({ i }: any) => {
          const dd = dot(q, uSd.element(i));
          If(dd.greaterThan(d1), () => {
            d2.assign(d1);
            d1.assign(dd);
          }).ElseIf(dd.greaterThan(d2), () => {
            d2.assign(dd);
          });
        });
        const k = smoothstep(1.02, 0.5, vn(p.mul(2.7).add(7.0)).add(float(1.0).sub(uHp).mul(1.1))).mul(uHp);
        const e = d1.sub(d2).div(float(0.007).add(k.mul(uHp).mul(0.02)));
        col.mulAssign(float(1.0).sub(k.mul(smoothstep(4.0, 0.6, e)).mul(0.75)));
        ht.assign(max(ht, smoothstep(1.0, 0.0, e).mul(k).mul(0.74).mul(uHeat)));
      });
      const en0 = max(dot(N, vU), 0.0);
      const en = en0.mul(en0).mul(smoothstep(1.75, 1.05, length(vP)));
      out.assign(col.add(hot(max(ht, en.mul(float(0.25).add(a2.mul(0.55)).add(vn(p.mul(9.0)).mul(0.25)))).mul(far))));
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 3. 軌道浮塢（yard.frag） */
export function createYardMat(U: Record<string, any>) {
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAirC = refU(U.uAirC, 'vec3');
  const uLit = refU(U.uLit, 'float');
  const uK = refU(U.uK, 'float');
  const uTime = refU(U.uTime, 'float');

  const aW = attribute('aW', 'vec4');
  const vW = varying(vec4(0.0), 'vYdW');
  const vN = varying(vec3(0.0), 'vYdN');
  const vP = varying(vec3(0.0), 'vYdP');
  const vO = varying(vec3(0.0), 'vYdO');

  const vert = Fn(() => {
    vW.assign(aW);
    vO.assign(positionLocal);
    vN.assign(normalize(mat3(modelWorldMatrix).mul(normalLocal)));
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vP.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const h1 = (p: any) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));

  const frag = Fn(() => {
    // 預先於統一控制流計算 fwidth（WGSL 規範）
    const wFw = fwidth(vW.xy.mul(vec2(150.0, 105.0)));

    const N = normalize(vN);
    const V = normalize(cameraPosition.sub(vP));
    const Uv = normalize(vP);
    const b = dot(vP, uSun);
    const q = length(vP.sub(uSun.mul(b)));
    const day = select(b.greaterThan(0.0), float(1.0), smoothstep(0.992, 1.018, q));
    const nd = max(dot(N, uSun), 0.0);
    const plate = float(0.55).add(h1(vec3(floor(vW.xy.mul(34.0)), vW.w)).mul(0.45));
    const al = vec3(0.085, 0.083, 0.082).mul(plate);
    const c = al.mul(uSunC).mul(nd).mul(day).mul(2.4).toVar();
    const rim = pow(max(float(1.0).sub(max(dot(N, V), 0.0)), 0.0), 3.0).mul(pow(max(dot(V.negate(), uSun), 0.0), 3.0));
    c.addAssign(uSunC.mul(rim).mul(day).mul(0.9));
    c.addAssign(al.mul(uAirC).mul(float(0.1).add(max(dot(N, Uv.negate()), 0.0).mul(0.3))).mul(float(0.25).add(day.mul(0.75))));

    If(vW.z.greaterThan(0.5), () => {
      const z = exp2(ceil(log2(max(max(wFw.x, wFw.y).mul(3.2), 1.0))));
      const g = vW.xy.mul(vec2(150.0, 105.0)).div(z);
      const i = floor(g);
      const f = abs(fract(g).sub(0.5));
      const wz = wFw.div(z);
      const r = h1(vec3(i, vW.w.add(z)));
      const win = smoothstep(0.36, float(0.36).sub(wz.x).sub(0.02), f.x)
        .mul(smoothstep(0.27, float(0.27).sub(wz.y).sub(0.02), f.y))
        .mul(step(0.66, r));
      const tint = mix(vec3(1.0, 0.7, 0.4), vec3(0.72, 0.88, 1.0), step(0.93, r));
      c.addAssign(tint.mul(win).mul(uLit).mul(float(0.25).add(fract(r.mul(37.0)).mul(1.6))));
    });

    const k = length(vO.sub(vec3(-1.36, 0.79, 0.0)));
    c.addAssign(vec3(3.0, 0.25, 0.12).mul(smoothstep(0.03, 0.0, k)).mul(float(0.25).add(step(0.5, fract(uTime.mul(0.6))).mul(0.75))));
    return vec4(c.mul(uK), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 4. 逆光碎石與薄霧（scree.frag） */
export function createScreeMat(U: Record<string, any>, isDust: boolean) {
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uK = refU(U.uK, 'float');
  const uRise = refU(U.uRise, 'float');

  const h1s: any = Fn(([pIn]: any) => {
    const p = fract(pIn.mul(0.1031)).toVar();
    p.addAssign(dot(p, p.zyx.add(31.32)));
    return fract(p.x.add(p.y).mul(p.z));
  });

  const vns: any = Fn(([p]: any) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0)));
    return mix(
      mix(
        mix(h1s(i), h1s(i.add(vec3(1, 0, 0))), f.x),
        mix(h1s(i.add(vec3(0, 1, 0))), h1s(i.add(vec3(1, 1, 0))), f.x),
        f.y,
      ),
      mix(
        mix(h1s(i.add(vec3(0, 0, 1))), h1s(i.add(vec3(1, 0, 1))), f.x),
        mix(h1s(i.add(vec3(0, 1, 1))), h1s(i.add(vec3(1, 1, 1))), f.x),
        f.y,
      ),
      f.z,
    );
  });

  const vP = varying(vec3(0.0), isDust ? 'vSdP' : 'vSrP');

  if (isDust) {
    const vert = Fn(() => {
      const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      vP.assign(w.xyz);
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
    })();

    const frag = Fn(() => {
      const V = normalize(vP.sub(cameraPosition));
      const mu = max(dot(V, uSun), 0.0);
      const s = float(0.0).toVar();
      Loop(3, ({ i }: any) => {
        const p = cameraPosition.add(V.mul(float(0.38).add(float(i).mul(0.42))));
        const b = dot(p, uSun);
        const q = length(p.sub(uSun.mul(b)));
        const day = select(b.greaterThan(0.0), float(1.0), smoothstep(0.985, 1.06, q));
        const w = vns(p.mul(5.0).add(3.0));
        const n = vns(p.mul(vec3(7.0, 13.0, 7.0)).add(w.mul(2.5))).mul(0.55).add(vns(p.mul(23.0).add(w.mul(3.0))).mul(0.3)).add(vns(p.mul(61.0)).mul(0.15));
        s.addAssign(day.mul(smoothstep(0.42, 0.8, n)).mul(float(0.35).add(w)));
      });
      const ph = pow(mu, 18.0).mul(0.42).add(pow(mu, 70.0).mul(0.7));
      const edge = smoothstep(0.775, 0.93, mu);
      return vec4(uSunC.mul(vec3(1.0, 0.93, 0.84)).mul(s).mul(ph).mul(edge).mul(uK).mul(uRise).mul(0.105), 1.0);
    })();

    return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, defines: { DUST: 1 }, ...GLOW_OPTS });
  }

  const vO = varying(vec3(0.0), 'vSrO');
  const vS = varying(float(0.0), 'vSrS');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    vS.assign(fract(float(instanceIndex).mul(0.618)));
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vP.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const frag = Fn(() => {
    const px = dFdx(vP);
    const py = dFdy(vP);
    const N0 = normalize(cross(px, py));
    const V = normalize(cameraPosition.sub(vP));
    const N1 = select(dot(N0, V).lessThan(0.0), N0.negate(), N0);
    const o = vO.mul(3.4).add(vS.mul(40.0));
    const n0 = vns(o).add(vns(o.mul(2.7)).mul(0.5));
    const lod = smoothstep(0.05, 0.0, length(fwidth(vO)));
    const g = cross(py, N1).mul(dFdx(n0)).add(cross(N1, px).mul(dFdy(n0)));
    const det = dot(px, cross(py, N1));
    const N = normalize(abs(det).mul(N1).sub(sign(det).mul(g).mul(length(px)).div(max(length(dFdx(vO)), 1e-6)).mul(0.16).mul(lod)));
    const b = dot(vP, uSun);
    const q = length(vP.sub(uSun.mul(b)));
    const day = select(b.greaterThan(0.0), float(1.0), smoothstep(0.985, 1.05, q));
    const mu = max(dot(V.negate(), uSun), 0.0);
    const d = length(cameraPosition.sub(vP));
    const al = vec3(0.12, 0.108, 0.098).mul(float(0.6).add(vS.mul(0.4))).mul(float(0.5).add(n0.mul(0.5)));
    const c0 = al.mul(uSunC).mul(max(dot(N, uSun), 0.0)).mul(day).mul(0.95);
    const T = uSun.sub(V.mul(dot(uSun, V)));
    const c1 = c0.add(
      uSunC
        .mul(pow(max(float(1.0).sub(max(dot(N, V), 0.0)), 0.0), 2.0))
        .mul(smoothstep(0.15, 0.95, dot(N, normalize(T.add(1e-5)))))
        .mul(pow(mu, 4.0))
        .mul(day)
        .mul(1.1),
    );
    const c = mix(c1, uSunC.mul(pow(mu, 14.0).mul(0.07).add(0.002)).mul(uRise).mul(day), smoothstep(0.5, 2.0, d).mul(0.75));
    return vec4(c, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 5. 彗星（comet.vert + comet.frag） */
export function createCometMat(U: Record<string, any>) {
  const uP = refU(U.uP, 'vec3');
  const uD = refU(U.uD, 'vec3');
  const uB = refU(U.uB, 'vec3');
  const uL = refU(U.uL, 'vec4');
  const uUn = refU(U.uUn, 'float');
  const uPx = refU(U.uPx, 'float');
  const uRes = refU(U.uRes, 'vec2');
  const uIon = refU(U.uIon, 'vec3');
  const uDust = refU(U.uDust, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uK = refU(U.uK, 'float');
  const uSeed = refU(U.uSeed, 'float');

  const aA = attribute('aA', 'vec4');
  const vS = varying(vec3(0.0), 'vCmS');
  const vK = varying(float(0.0), 'vCmK');
  const vF = varying(float(0.0), 'vCmF');
  const vW = varying(float(1.0), 'vCmW');

  const czLoc = (pIn: any) => {
    const p = pIn.div(uUn);
    const d = max(length(p), 1e-4);
    return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
  };

  const path = (u: any) =>
    select(
      aA.z.lessThan(1.5),
      uD.mul(uL.y).mul(u),
      uD.mul(uL.z).mul(u).mul(float(1.0).sub(u.mul(0.18))).add(uB.mul(uL.z).mul(u).mul(u).mul(0.34)),
    );

  const vert = Fn(() => {
    vK.assign(aA.z);
    vW.assign(1.0);
    const d = length(uP);
    const projY = cameraProjectionMatrix.element(1).y;
    const pix = d.div(projY.mul(uRes.y).mul(0.5)).mul(uPx);
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    If(aA.z.lessThan(0.5), () => {
      const z = uP.div(max(d, 1e-6));
      const x = normalize(cross(z, vec3(0.0, 1.0, 0.0)));
      const y = cross(x, z);
      const r = max(uL.x, pix.mul(7.0));
      vS.assign(vec3(aA.xy, uL.x.div(r)));
      vF.assign(smoothstep(0.3, 7.0, d.div(uL.x)).mul(0.94).add(0.06));
      out.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(czLoc(uP.add(x.mul(aA.x).add(y.mul(aA.y)).mul(r))), 1.0)));
    }).Else(() => {
      const u = aA.x.mul(aA.x);
      const P = uP.add(path(u));
      const t = normalize(path(u.add(0.01)).sub(path(max(u.sub(0.01), 0.0))));
      const e0 = cross(t, normalize(P));
      const l = length(e0);
      const e = e0.div(max(l, 1e-4));
      const w0 = select(
        aA.z.lessThan(1.5),
        uL.x.mul(0.5).add(uL.y.mul(0.045).mul(pow(max(u, 1e-6), 0.8))),
        uL.x.mul(0.7).add(uL.z.mul(0.17).mul(pow(max(u, 1e-6), 0.75))),
      );
      const w = max(w0, length(P).div(projY.mul(uRes.y).mul(0.5)).mul(uPx).mul(1.4));
      vW.assign(w);
      vS.assign(vec3(u, aA.y.mul(w), l));
      vF.assign(
        smoothstep(0.0, 0.35, l)
          .mul(smoothstep(0.4, 3.0, length(P).div(w)))
          .mul(smoothstep(0.0, 2.5, length(P.sub(uP)).div(uL.x).add(d.div(uL.x).mul(0.02)))),
      );
      out.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(czLoc(P.add(e.mul(aA.y).mul(w))), 1.0)));
    });
    return out;
  })();

  const frag = Fn(() => {
    const v = vS.toVar();
    If(vK.greaterThan(0.5), () => {
      v.y.divAssign(vW);
    });
    const y = v.y.mul(v.y);
    const c = vec3(0.0).toVar();

    If(vK.lessThan(0.5), () => {
      const r = length(vS.xy);
      If(r.greaterThan(1.0), () => {
        Discard();
      });
      const s = r.div(max(vS.z, 1e-5));
      c.assign(
        uDust
          .mul(exp(r.mul(r).negate().mul(26.0)).mul(1.6).mul(vS.z).add(exp(r.negate().mul(5.0)).mul(0.55)))
          .mul(float(1.0).sub(r))
          .add(uIon.mul(exp(r.negate().mul(3.2))).mul(0.22).mul(float(1.0).sub(r)))
          .add(exp(r.mul(r).negate().mul(select(s.greaterThan(r), float(42.0), float(90.0)))).mul(vec3(0.9))),
      );
    }).ElseIf(vK.lessThan(1.5), () => {
      const n = fbm(vec3(v.y.mul(5.0).add(uSeed), v.x.mul(5.0).sub(uTime.mul(0.05)), uSeed), int(4));
      const k = fbm(vec3(v.y.mul(17.0), v.x.mul(2.2).sub(uTime.mul(0.03)), uSeed.add(9.0)), int(3));
      c.assign(
        uIon
          .mul(exp(y.negate().mul(30.0)).mul(0.5).add(exp(y.negate().mul(4.0)).mul(0.55).mul(smoothstep(0.3, 0.72, n.mul(0.5).add(k.mul(0.5)))).mul(1.9)))
          .mul(pow(max(float(1.0).sub(vS.x), 0.0), 1.5))
          .mul(float(1.0).sub(y))
          .mul(0.62),
      );
    }).Else(() => {
      const k = vn(vec3(v.y.mul(9.0).add(v.x.mul(4.0)), v.x.mul(3.0), uSeed));
      const n = fbm(vec3(v.y.mul(2.0).add(uSeed), v.x.mul(4.0).sub(uTime.mul(0.01)), 2.0), int(3));
      c.assign(
        uDust
          .mul(exp(y.negate().mul(3.2)))
          .mul(float(1.0).sub(y))
          .mul(pow(max(float(1.0).sub(vS.x), 0.0), 1.9))
          .mul(float(0.3).add(n.mul(0.34)).add(k.mul(0.22).mul(smoothstep(0.1, 0.6, vS.x)))),
      );
    });
    return vec4(c.mul(vF).mul(uK), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}

/** 6. 小行星帶實體石頭（belt.ts ROCKF，也給彗核共用） */
export function createBeltRockMat(U: Record<string, any>) {
  const uSunW = refU(U.uSunW, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAAA = refU(aaaU.uAAA, 'float');

  const aS = attribute('aS', 'float');
  const vO = varying(vec3(0.0), 'vBrO');
  const vW = varying(vec3(0.0), 'vBrW');
  const vS = varying(float(0.0), 'vBrS');
  const vE = varying(float(0.0), 'vBrE');

  const vert = Fn(() => {
    const o = vec3(aS.mul(61.0), aS.mul(17.0), aS.mul(37.0));
    const r = min(1.0, float(0.64).add(fbm(positionLocal.mul(1.05).add(o), int(3)).mul(0.6)).sub(smoothstep(0.62, 0.8, vn(positionLocal.mul(1.7).sub(o))).mul(0.12)));
    const p = positionLocal.mul(r);
    vO.assign(p);
    vS.assign(aS);
    vE.assign(length(mat3(modelWorldMatrix).mul(vec3(1.0, 0.0, 0.0))));
    const w = modelWorldMatrix.mul(vec4(p, 1.0));
    vW.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const pit: any = Fn(([p, sVal]: any) => {
    const i = floor(p);
    const f = p.sub(i);
    const h = float(0.0).toVar();
    Loop({ start: 0, end: 2, type: 'int', name: 'a' }, ({ a }: any) => {
      Loop({ start: 0, end: 2, type: 'int', name: 'b' }, ({ b }: any) => {
        Loop({ start: 0, end: 2, type: 'int', name: 'c' }, ({ c }: any) => {
          const g = vec3(float(a), float(b), float(c));
          const k = h33(i.add(g).add(sVal));
          const R = float(0.2).add(k.y.mul(k.y).mul(0.42));
          const d = length(g.add(k.sub(0.5).mul(0.5)).sub(f)).div(R);
          h.addAssign(
            select(
              d.lessThan(1.0),
              d.mul(d).sub(1.0).mul(R).mul(0.8).add(R.mul(0.22).mul(smoothstep(0.6, 1.0, d))),
              R.mul(0.22).mul(exp(float(1.0).sub(d).mul(5.0))),
            ),
          );
        });
      });
    });
    return h;
  });

  const hgt: any = Fn(([o, sVal]: any) => {
    const q = o.add(sVal.mul(7.0));
    return pit(q.mul(1.7), sVal)
      .mul(0.34)
      .add(pit(q.mul(4.3), sVal).mul(0.13))
      .add(fbm(q.mul(2.1), int(4)).sub(0.5).mul(0.22))
      .add(vn(q.mul(19.0)).mul(0.6).add(vn(q.mul(47.0)).mul(0.4)).sub(0.5).mul(0.032));
  });

  const frag = Fn(() => {
    const fx = dFdx(vW);
    const fy = dFdy(vW);
    const n0 = normalize(cross(fx, fy));
    const v = normalize(cameraPosition.sub(vW));
    const n1 = select(dot(n0, v).lessThan(0.0), n0.negate(), n0);
    const gl = dot(n1, uSunW);
    const q = vO.add(vS.mul(7.0));
    const a = fbm(q.mul(2.1), int(4));
    const b = vn(q.mul(19.0)).mul(0.6).add(vn(q.mul(47.0)).mul(0.4));
    const h = hgt(vO, vS);
    const r1 = cross(fy, n1);
    const r2 = cross(n1, fx);
    const det = dot(fx, r1);
    const gr0 = sign(det).mul(hgt(vO.add(dFdx(vO)), vS).sub(h).mul(r1).add(hgt(vO.add(dFdy(vO)), vS).sub(h).mul(r2)));
    const ln = length(gr0);
    const lim = abs(det).mul(1.6);
    const gr = select(ln.greaterThan(lim), gr0.mul(lim.div(max(ln, 1e-6))), gr0);
    const n = normalize(abs(det).mul(n1).sub(gr.mul(vE)));
    const c0 = select(
      vS.lessThan(0.5),
      mix(vec3(0.075, 0.07, 0.066), vec3(0.16, 0.145, 0.13), a),
      select(
        vS.lessThan(0.86),
        mix(vec3(0.15, 0.085, 0.055), vec3(0.27, 0.18, 0.125), a),
        mix(vec3(0.17, 0.185, 0.2), vec3(0.33, 0.36, 0.385), smoothstep(0.35, 0.7, a)),
      ),
    );
    const c = c0.mul(float(0.62).add(b.mul(0.75))).mul(float(1.0).add(clamp(h.mul(1.5), -0.45, 0.5)));
    const nd = max(dot(n, uSunW), 0.0).mul(smoothstep(-0.12, 0.38, gl));
    const sp = pow(max(dot(normalize(uSunW.add(v)), n), 0.0), 24.0).mul(select(vS.lessThan(0.5), float(0.05), select(vS.lessThan(0.86), float(0.1), float(0.26))));
    // Phase 2E #1：小行星帶岩石採用 EON 能量守恆粉塵粗糙漫反射（鉗制防掠射奇異值）
    const eonRaw = BRDF_EON({
      lightDirection: uSunW,
      diffuseColor: clamp(c, vec3(0.0), vec3(1.0)),
      roughness: float(0.92),
      normalView: n,
      viewDirection: v,
    }).mul(3.14159265);
    const cSun = mix(c, min(eonRaw, c.mul(1.28)), uAAA.mul(smoothstep(0.02, 0.22, nd)));
    const l = cSun
      .mul(uSunC.mul(nd).mul(2.15))
      .add(c.mul(vec3(0.026, 0.03, 0.04).mul(float(1.4).add(n.y)).add(uSunC.mul(0.03).mul(max(dot(n, v), 0.0)))))
      .add(uSunC.mul(sp).mul(nd));
    return vec4(l, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 7. 小行星帶遠景光點帶（belt.ts far） */
export function createBeltFarMat(U: Record<string, any>) {
  const uEye = refU(U.uEye, 'vec3');
  const uUn = refU(U.uUn, 'float');
  const uB = refU(U.uB, 'vec4');
  const uRes = refU(U.uRes, 'vec2');
  const uPx = refU(U.uPx, 'float');
  const uK = refU(U.uK, 'float');
  const uTime = refU(U.uTime, 'float');
  const uC = refU(U.uC, 'vec3');

  const aA = attribute('aA', 'vec4');
  const vQ = varying(vec2(0.0), 'vBfQ');
  const vC = varying(vec3(0.0), 'vBfC');

  const cz = (pIn: any) => {
    const p = pIn.sub(uEye).div(uUn);
    const d = max(length(p), 1e-4);
    return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
  };

  const vert = Fn(() => {
    vQ.assign(positionLocal.xy);
    vC.assign(vec3(0.0));
    const a = aA.x.add(uB.w);
    const R = uB.x.mul(float(1.0).add(aA.y.mul(uB.y)));
    const P = vec3(cos(a).mul(R), aA.z.mul(uB.z), sin(a).negate().mul(R));
    const e = P.sub(uEye);
    const d = length(e);
    const aw2 = aA.w.mul(aA.w);
    const big = aw2.mul(aw2);
    const s = float(0.95).add(big.mul(1.5)).mul(uPx);
    const c = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cz(P), 1.0)).toVar();
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(c.w.greaterThanEqual(0.05), () => {
      c.xy.addAssign(positionLocal.xy.mul(s).div(uRes).mul(c.w));
      out.assign(c);
      const ph = float(0.45).add(max(dot(normalize(P), e.div(max(d, 1e-5))), 0.0).mul(0.55));
      const tw = float(0.75).add(sin(uTime.mul(float(0.5).add(aA.w.mul(2.0))).add(aA.x.mul(40.0))).mul(0.25));
      vC.assign(
        uC
          .mul(vec3(0.95, 0.86, 0.74))
          .mul(ph)
          .mul(tw)
          .mul(float(0.34).add(big.mul(1.7)))
          .mul(uK)
          .mul(smoothstep(30.0, 400.0, d))
          .mul(clamp(uB.x.mul(0.35).div(max(d, 1e-5)), 0.42, 1.0)),
      );
    });
    return out;
  })();

  const frag = Fn(() => {
    const r = dot(vQ, vQ);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    return vec4(vC.mul(float(1.0).sub(r)), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS });
}

/** 8. 地表航班與撤離船（exodus.vert + exodus.frag） */
export function createExodusMat(U: Record<string, any>) {
  const uT = refU(U.uT, 'float');
  const uRes = refU(U.uRes, 'vec2');
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');

  const aN = attribute('aN', 'vec4');
  const aT = attribute('aT', 'vec4');
  const aK = attribute('aK', 'vec4');

  const vQ = varying(vec2(0.0), 'vExQ');
  const vK = varying(vec4(0.0), 'vExK');
  const vH = varying(float(0.0), 'vExH');
  const vA = varying(float(0.0), 'vExA');

  const at = (s: any) => {
    const isEv = aK.w.lessThan(0.5);
    const a = select(isEv, aK.x.mul(s).mul(s), aK.x.mul(s));
    const h = select(
      isEv,
      aK.y.mul(pow(max(s, 0.0), 1.6)).add(float(3.2).mul(pow(max(s.sub(0.52), 0.0), 2.2))),
      aK.y.mul(4.0).mul(s).mul(float(1.0).sub(s)),
    );
    return aN.xyz.mul(cos(a)).add(aT.xyz.mul(sin(a))).mul(float(1.0012).add(h));
  };

  const vert = Fn(() => {
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const life = aT.w;
    const age = uT.sub(aN.w);
    const ev = float(1.0).sub(aK.w);
    const W = mix(3.2, life.mul(0.42), ev);
    const x = positionLocal.x;
    vQ.assign(positionLocal.xy);
    vA.assign(0.0);
    vH.assign(0.0);
    vK.assign(vec4(0.0));

    If(age.greaterThanEqual(0.0).and(age.lessThanEqual(life.add(W))), () => {
      const isHead = positionLocal.z.greaterThan(0.5);
      const e = select(isHead, age, age.sub(x.mul(x).mul(W)));
      const s = clamp(e.div(max(life, 1e-5)), 0.0, 1.0);
      const p = at(s);
      const v = modelViewMatrix.mul(vec4(p, 1.0)).xyz.toVar();
      If(v.z.lessThanEqual(-0.012), () => {
        const r = length(p);
        const big = float(0.75).add(float(1.5).mul(aK.z).mul(aK.z).mul(aK.z));
        const projY = cameraProjectionMatrix.element(1).y;
        const px = float(2.0).mul(v.z.negate()).div(projY.mul(uRes.y)).toVar();
        const day = dot(p.div(max(r, 1e-5)), uSun);
        const lit = smoothstep(-0.1, 0.06, day.add(sqrt(max(float(1.0).sub(float(1.0).div(r.mul(r))), 0.0))));
        vH.assign(r.sub(1.0));
        vK.assign(vec4(lit, aK.z, positionLocal.z, ev));
        const vaBase = smoothstep(0.0, 0.25, age).mul(select(age.greaterThan(life), float(0.0), float(1.0)));
        If(isHead, () => {
          const w0 = max(float(0.0011).mul(big).mul(mix(0.6, 1.0, ev)), px.mul(select(ev.greaterThan(0.5), float(1.25).add(big.mul(0.75)), float(1.5))));
          const w = min(w0, px.mul(22.0));
          v.xy.addAssign(vec2(x, positionLocal.y).mul(w).mul(select(ev.greaterThan(0.5), float(2.1), float(1.6))));
          vA.assign(vaBase.mul(float(1.0).sub(smoothstep(0.86, 1.0, s))));
        }).Else(() => {
          const q = modelViewMatrix.mul(vec4(at(clamp(e.add(life.mul(0.06 / 8.0)).div(max(life, 1e-5)), 0.0, 1.02)), 1.0)).xyz;
          const t0 = q.xy.div(q.z.negate()).sub(v.xy.div(v.z.negate()));
          const l = length(t0);
          const t = select(l.greaterThan(1e-6), t0.div(max(l, 1e-6)), vec2(0.0, 1.0));
          const w0 = select(ev.greaterThan(0.5), big.mul(float(0.001).add(x.mul(float(0.0055).add(r.sub(1.0).mul(0.05))))), float(0.0006).add(x.mul(0.0012)));
          const f = px.mul(select(ev.greaterThan(0.5), float(0.62).add(big.mul(0.32)), float(0.62)));
          vA.assign(
            float(1.0)
              .sub(smoothstep(life.mul(0.92), life.add(W), age))
              .mul(min(1.0, w0.div(max(f, 1e-6))))
              .mul(select(e.lessThan(0.0), float(0.0), float(1.0))),
          );
          const w = min(max(w0, f), px.mul(70.0));
          v.xy.addAssign(vec2(t.y.negate(), t.x).mul(positionLocal.y).mul(w));
        });
        out.assign(cameraProjectionMatrix.mul(vec4(v, 1.0)));
      });
    });
    return out;
  })();

  const frag = Fn(() => {
    const K = clamp(vK, 0.0, 1.0);
    const A = clamp(vA, 0.0, 1.0);
    const H = clamp(vH, 0.0, 9.0);
    If(A.lessThanEqual(0.0), () => {
      Discard();
    });
    const ev = K.w;
    const out = vec4(0.0).toVar();
    If(K.z.greaterThan(0.5), () => {
      const d = length(vQ);
      const c = exp(d.mul(d).negate().mul(13.0)).add(exp(d.mul(d).negate().mul(3.0)).mul(0.1)).mul(float(1.0).sub(smoothstep(0.75, 1.0, d)));
      const k = mix(vec3(2.3, 2.0, 1.5), vec3(3.3, 2.3, 1.35).mul(float(0.85).add(sin(uT.mul(31.0).add(K.y.mul(90.0))).mul(0.15))), ev);
      out.assign(vec4(k.mul(c).mul(A), 0.0));
    }).Else(() => {
      const x = clamp(vQ.x, 0.0, 1.0);
      const y = clamp(vQ.y, -1.0, 1.0);
      const n = select(ev.greaterThan(0.5), vn(vec3(x.mul(x).mul(26.0).add(K.y.mul(50.0)), y.mul(1.6), K.y.mul(9.0))), float(0.6));
      const b0 = float(1.0).sub(y.mul(y));
      const b = b0.mul(b0);
      const a0 = select(ev.greaterThan(0.5), float(0.42).add(n.mul(0.58)).mul(pow(max(float(1.0).sub(x), 0.0), 1.05)).mul(exp(H.negate().mul(1.7))), float(0.2).mul(float(1.0).sub(x)));
      const a = a0.mul(b).mul(A);
      const c = uSunC.mul(float(0.045).add(K.x.mul(0.8))).mul(mix(vec3(0.8, 0.86, 0.95), vec3(1.0), n)).add(vec3(0.01, 0.014, 0.022));
      const f = ev.mul(exp(x.negate().mul(17.0))).mul(b).mul(A);
      out.assign(vec4(c.mul(a).add(vec3(3.4, 1.35, 0.38).mul(f)).add(float(1.0).sub(ev).mul(vec3(0.95, 0.72, 0.42)).mul(a).mul(float(1.0).sub(K.x.mul(0.7)))), a));
    });
    return out;
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
