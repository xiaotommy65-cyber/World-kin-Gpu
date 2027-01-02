/* ───────────── 星球上的城市 ───────────── */
import * as TSL from 'three/tsl';
import { SLIM, aaaU } from '../../js/aaa';
import { NL, NW } from '../../js/glsl';
import { each, makeNodeMat, positionLocal, refArr, refTex2D, refU } from '../helpers';
import { sampleSpaceIBL } from '../craft/ibl';
import { hot } from '../lib/ramp';
import { AIR_H, bindPlanetU } from './air';

const {
  Fn,
  If,
  Loop,
  Break,
  float,
  vec2,
  vec3,
  vec4,
  floor,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  sin,
  cos,
  acos,
  atan,
  dot,
  cross,
  reflect,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  dFdx,
  dFdy,
  attribute,
  storage,
  instanceIndex,
  cameraProjectionMatrix,
  modelViewMatrix,
  varying,
} = TSL as any;

/** 1. 立體城市（city.vert + city.frag；可選掛載 D7 GPU Compute 視錐／地平線剔除 StorageBuffer） */
export function createCityMat(
  U: Record<string, any>,
  gpuHandle?: { cap: number; sA: any; sB: any; sC: any; sIdx: any } | null,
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

  const sA = gpuHandle ? storage(gpuHandle.sA, 'vec4', gpuHandle.cap) : null;
  const sB = gpuHandle ? storage(gpuHandle.sB, 'vec4', gpuHandle.cap) : null;
  const sC = gpuHandle ? storage(gpuHandle.sC, 'vec4', gpuHandle.cap) : null;
  const slot = gpuHandle ? storage(gpuHandle.sIdx, 'uint', gpuHandle.cap).element(instanceIndex) : null; // 只畫看得見的：第幾份 → 哪一棟

  const iA = gpuHandle ? sA.element(slot) : attribute('iA', 'vec4');
  const iB = gpuHandle ? sB.element(slot) : attribute('iB', 'vec4');
  const iC = gpuHandle ? sC.element(slot) : attribute('iC', 'vec4');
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
    const gpuClip = vec4(2.0, 2.0, 2.0, 1.0).toVar();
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
      const f = iB.xyz
        .mul(cos(q))
        .sub(iA.xyz.mul(sin(q)))
        .mul(select(sd.greaterThan(0.5), float(-1.0), float(1.0)));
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
      outP.assign(
        c.add(
          f
            .mul(P.z)
            .mul(3.6)
            .add(s.mul(P.x))
            .add(u.mul(P.y.sub(0.5)).mul(0.8))
            .mul(z),
        ),
      );
      vP.assign(outP);
      vN.assign(u);
      vUp.assign(u);
      vF.assign(vec4(0.0));
      vK.assign(vec4(sk, sd, 0.0, 0.0));
      vE.assign(
        select(dot(f, v).greaterThan(0.0), vec3(1.0, 0.93, 0.8).mul(2.6), vec3(1.0, 0.13, 0.06).mul(1.7)).mul(
          mix(0.35, 1.0, k),
        ),
      );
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
        each(NW, ctx.uAny.z, (i: any) => {
          const wb = ctx.uWB.element(i);
          If(wb.w.greaterThan(0.0), () => {
            const wa = ctx.uWA.element(i);
            const x = acos(clamp(dot(n, wa.xyz), -1.0, 1.0))
              .sub(wa.w)
              .div(wb.w);
            ln.addAssign(
              exp(x.mul(x).negate())
                .mul(0.1)
                .mul(min(length(wb.rgb), 2.0))
                .mul(fract(sd.mul(5.1)).sub(0.3)),
            );
          });
        });
      });
      const gone = step(0.3, d.g).toVar();
      If(ctx.uAny.x.greaterThan(0.5), () => {
        each(8, ctx.uAny.x, (i: any) => {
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
      const q = select(
        gone.greaterThan(0.5).or(H.lessThanEqual(0.0)),
        vec3(0.0, -0.05, 0.0),
        vec3(q0.x.mul(cl).add(q0.y.mul(sl)), q0.y.mul(cl).sub(q0.x.mul(sl)), q0.z),
      );
      const g = float(1.0).add(ctx.lift(u)).sub(d.g.mul(0.05));
      const vp = n.mul(g.add(y0).add(q.y)).add(X.mul(q.x)).add(Z.mul(q.z)).toVar();
      Loop(3, ({ i }: any) => {
        const bh = ctx.uBH.element(i);
        If(bh.w.greaterThan(0.0), () => {
          const b = bh.xyz.sub(vp);
          const l = length(b);
          vp.addAssign(
            b
              .div(max(l, 1e-5))
              .mul(bh.w)
              .mul(0.075)
              .mul(exp(l.mul(l).negate().mul(9.0))),
          );
        });
      });
      outP.assign(vp);
      vP.assign(vp);
      const bat = float(1.0)
        .sub(iC.x)
        .mul(abs(aN.x).mul(iB.x).add(abs(aN.z).mul(iB.y)))
        .mul(0.5)
        .div(max(iB.z, 1e-5));
      const m0 = normalize(vec3(aN.x, aN.y.add(select(aN.y.greaterThan(0.5), float(0.0), bat)), aN.z));
      const m = vec3(m0.x.mul(cl).add(m0.y.mul(sl)), m0.y.mul(cl).sub(m0.x.mul(sl)), m0.z);
      vN.assign(X.mul(m.x).add(n.mul(m.y)).add(Z.mul(m.z)));
      vUp.assign(n);
      vF.assign(
        vec4(
          vec2(
            select(
              aN.y.greaterThan(0.5),
              P.x.mul(iB.x),
              select(abs(aN.x).greaterThan(0.5), P.z.mul(iB.y), P.x.mul(iB.x)),
            ),
            select(aN.y.greaterThan(0.5), P.z.mul(iB.y), P.y.mul(H).add(y0)),
          ).div(uStorey),
          P.y,
          y0.add(P.y.mul(H)).div(uStorey),
        ),
      );
      vK.assign(vec4(sk, sd, abs(iC.w), max(hit, smoothstep(0.05, 0.4, d.b))));
      const ex = ctx.glow(u).r.mul(step(n.y, ctx.uHeal)).toVar();
      If(ctx.uAny.y.greaterThan(0.5).and(n.y.lessThanEqual(ctx.uHeal)), () => {
        each(6, ctx.uAny.y, (i: any) => {
          const fz = ctx.uFz.element(i);
          If(fz.w.greaterThan(0.0).and(acos(clamp(dot(n, fz.xyz), -1.0, 1.0)).lessThan(fz.w.sub(0.035))), () => {
            ex.assign(-1.0);
          });
        });
      });
      vE.assign(vec3(ex, aN.y, max(iB.x, iB.y).mul(0.5).div(uStorey)));
    });

    gpuClip.assign(cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(outP, 1.0)));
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
      })
        .ElseIf(k.lessThan(1.5), () => {
          al.assign(mix(vec3(0.03, 0.04, 0.05), uToneB.mul(0.45), fract(sd.mul(9.1)).mul(0.35)));
          gls.assign(1.0);
          open.assign(1.0);
        })
        .ElseIf(k.lessThan(2.5), () => {
          al.assign(mix(uToneA.mul(1.3), vec3(0.13, 0.135, 0.14), 0.5));
        })
        .ElseIf(k.lessThan(3.5), () => {
          al.assign(mix(vec3(0.03, 0.062, 0.026), vec3(0.085, 0.105, 0.045), h1(floor(vF.xy.mul(1.7)))));
        })
        .ElseIf(k.lessThan(4.5), () => {
          e.assign(
            vec3(0.8, 0.92, 1.0)
              .mul(float(0.35).add(night.mul(1.5)))
              .mul(live),
          );
        })
        .ElseIf(k.lessThan(5.5), () => {
          al.assign(mix(uToneB.mul(0.8), vec3(0.16), 0.4));
        })
        .Else(() => {
          e.assign(
            hot(
              float(0.62)
                .add(sin(ctx.uTime.mul(1.7).add(sd.mul(40.0))).mul(0.18))
                .add(sin(ctx.uTime.mul(4.1).add(vF.x)).mul(0.12)),
            )
              .mul(live)
              .mul(1.5),
          );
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
            mix(
              0.72,
              mix(
                0.86,
                mix(0.55, 1.05, step(0.42, abs(fract(w.x.div(6.0).add(sd.mul(3.0))).sub(0.5)))),
                step(0.4, fract(sd.mul(5.7))),
              ),
              mid,
            ),
            mix(1.1, select(gls.greaterThan(0.5), float(0.7), float(0.3)), fr),
            near,
          ),
        );
        al.mulAssign(float(1.0).sub(band.mul(mid).mul(0.35)));
        const cool = step(0.62, fract(sd.mul(17.3)));
        const lc = mix(ctx.uCity, vec3(0.8, 0.9, 1.0), cool.mul(0.6)).mul(
          float(0.55)
            .add(h1(c.add(s0)).mul(0.9).mul(near))
            .add(float(1.0).sub(near).mul(0.45)),
        );
        const a = a0.mul(mix(0.1, 1.7, pow(fract(sd.mul(29.3)), 2.2))).mul(mix(0.75, 1.5, vF.z.mul(vF.z)));
        // B4 AAA 強化白晝／暮色摩天樓室內與全息燈光對比，避免白晝高樓一片死黑
        const winDay = mix(float(0.05), float(0.24), uAAA);
        e.addAssign(
          lc
            .mul(a)
            .mul(float(1.0).sub(band.mul(0.8)))
            .mul(live)
            .mul(night.mul(1.55).add(winDay)),
        );
        // B4 建築垂直發光脊線（電青／琥珀雙色邊角導引光條，拉出超巨構建築尺度與科技層次）
        const rim = smoothstep(0.42, 0.14, vE.z.sub(abs(vF.x)))
          .mul(step(mix(0.72, 0.56, uAAA), fract(sd.mul(23.7))))
          .mul(gls);
        const spineCol = mix(vec3(0.22, 0.86, 1.35), vec3(1.45, 0.72, 0.25), step(0.68, fract(sd.mul(41.3))));
        const spineVis = mix(night.mul(0.9), night.mul(1.35).add(day.mul(0.42)), uAAA);
        e.addAssign(
          mix(vec3(0.7, 0.86, 1.0), spineCol, uAAA)
            .mul(rim)
            .mul(live)
            .mul(spineVis),
        );
      }).ElseIf(top.greaterThan(0.5).and(k.lessThan(3.0)), () => {
        const r = vF.xy;
        al.mulAssign(float(0.8).add(h1(floor(r.mul(1.1)).add(floor(sd.mul(97.0)))).mul(0.35)));
        al.mulAssign(
          float(1.0).sub(
            step(0.8, h1(floor(r.mul(2.3)).add(7.0)))
              .mul(near)
              .mul(0.4),
          ),
        );
      });

      If(k.greaterThan(4.5).and(k.lessThan(5.5)).and(top.greaterThan(0.5)), () => {
        const q = fract(length(vF.xy).mul(0.42));
        e.addAssign(
          ctx.uCity
            .mul(smoothstep(0.1, 0.0, abs(q.sub(0.5))))
            .mul(float(0.18).add(uAAA.mul(0.22)).add(night.mul(1.2)))
            .mul(live),
        );
      });
      // B4 高塔頂部脈衝赤紅航空警戒燈海（HDR 峰值觸發細銳變形紅光，極具《銀翼殺手》天際線標誌感）
      If(
        k
          .greaterThan(1.5)
          .and(k.lessThan(2.5))
          .and(vF.z.greaterThan(mix(0.9, 0.86, uAAA)))
          .and(vE.z.lessThan(0.75))
          .and(sd.greaterThan(mix(0.35, 0.22, uAAA))),
        () => {
          const pulse = step(0.72, fract(ctx.uTime.mul(0.55).add(sd.mul(9.0))));
          const beaconPow = mix(float(0.25).add(pulse.mul(2.0)), float(0.65).add(pulse.mul(3.4)), uAAA);
          e.addAssign(vec3(1.0, 0.12, 0.06).mul(beaconPow).mul(live));
        },
      );

      al.assign(mix(al, vec3(0.02, 0.017, 0.016).mul(float(0.6).add(sd)), vK.w.mul(0.85)));
      const fz = max(vE.x.negate(), 0.0);
      al.assign(mix(al, vec3(0.3, 0.44, 0.54).mul(float(0.6).add(sd.mul(0.6))), fz.mul(float(0.45).add(top.mul(0.4)))));
      // AAA 強化都市峽谷垂直遮蔽＋玻璃帷幕真實 HDRI 反射＋街谷暖光與建築立體感
      const ao = mix(mix(0.3, 0.08, uAAA), 1.0, smoothstep(-1.0, mix(7.0, 10.0, uAAA), vF.w));
      const sh = mix(
        smoothstep(-2.0, 3.0, vF.w.sub(float(9.0).mul(float(1.0).sub(smoothstep(0.0, 0.75, up))))),
        1.0,
        mix(0.12, 0.05, uAAA),
      );
      const nd = max(dot(N, ctx.uSun), 0.0);
      const sunc = mix(vec3(1.5, 0.55, 0.2), vec3(1.55, 1.45, 1.32), smoothstep(-0.02, 0.35, up)).mul(ctx.uSunC);
      const skyl = ctx.tAir
        .sample(ctx.airUV(float(1.0), up))
        .level(0.0)
        .rgb.mul(ctx.airB())
        .mul(AIR_H * 3.2)
        .mul(ctx.uSunC);
      const R = reflect(V.negate(), N);
      const c = al
        .mul(
          sunc
            .mul(nd)
            .mul(day)
            .mul(sh)
            .mul(mix(1.9, 2.35, uAAA))
            .add(
              vec3(0.013, 0.017, 0.026)
                .mul(mix(2.0, 0.85, uAAA))
                .add(skyl.mul(mix(1.0, 1.15, uAAA)))
                .mul(float(0.62).add(dot(N, vUp).mul(0.38)))
                .mul(ao),
            )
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
                  .add(
                    sunc
                      .mul(pow(max(dot(R, ctx.uSun), 0.0), 60.0))
                      .mul(day)
                      .mul(sh)
                      .mul(float(0.25).add(gls.mul(mix(1.1, 1.75, uAAA))))
                      .mul(float(1.0).sub(vK.w)),
                  ),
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
          .mul(
            select(
              top.greaterThan(0.5),
              float(0.3).add(exp(max(vF.w, 0.0).negate().mul(0.2)).mul(0.25)),
              exp(max(vF.w, 0.0).negate().mul(0.35)).mul(2.3).add(0.12),
            ),
          ),
      );
      If(ctx.uAny.w.greaterThan(0.5), () => {
        each(NL, ctx.uAny.w, (i: any) => {
          const lb = ctx.uLB.element(i);
          If(lb.r.add(lb.b).greaterThan(0.0), () => {
            const la = ctx.uLA.element(i);
            const L = la.xyz.sub(vP);
            const q = dot(L, L);
            c.addAssign(
              al
                .add(0.02)
                .mul(lb)
                .mul(float(0.25).add(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0).mul(0.75)))
                .div(float(1.0).add(q.mul(la.w))),
            );
          });
        });
      });
      if (!SLIM)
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
              c.addAssign(
                al
                  .add(0.02)
                  .mul(lb)
                  .mul(0.52)
                  .mul(float(0.25).add(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0).mul(0.75)))
                  .div(float(1.0).add(q.mul(la.w))),
              );
            });
          });
        });
      c.addAssign(
        e.add(
          hot(vE.x.mul(1.1))
            .mul(exp(max(vF.w, 0.0).negate().mul(0.45)))
            .mul(step(0.02, vE.x)),
        ),
      );
      // A3/B4 低軌大氣距離景深霧（克制深邃鈷藍景深，保持遠景摩天樓銳利與高反差不泛白）
      const camDist = length(ctx.uCam.sub(vP));
      const aerial = float(1.0)
        .sub(exp(max(camDist.sub(0.14), 0.0).negate().mul(2.4)))
        .mul(uAAA);
      const sunFwd = pow(max(dot(V.negate(), ctx.uSun), 0.0), 5.0);
      const hazeCol = mix(
        skyl.mul(0.22).add(vec3(0.012, 0.028, 0.072)),
        sunc.mul(0.38).add(vec3(0.12, 0.06, 0.02)),
        sunFwd.mul(day),
      );
      const cHazed = mix(c, hazeCol, clamp(aerial.mul(0.42), 0.0, 0.45));
      out.assign(cHazed.mul(float(1.0).sub(at.a)).add(at.rgb));
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}
