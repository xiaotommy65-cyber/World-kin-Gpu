/* ───────────── 地表的傷：坑洞視差、貫穿孔、冰霜、焦土、震波、熔熱與裂紋 ───────────── */
import * as TSL from 'three/tsl';
import { SLIM } from '../../../js/aaa';
import { NL, NW } from '../../../js/glsl';
import { each } from '../../helpers';
import { hot } from '../../lib/ramp';
import type { Nodes, Skin } from './bind';

const {
  If,
  Loop,
  Break,
  Continue,
  Discard,
  float,
  vec2,
  vec3,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  sin,
  acos,
  dot,
  cross,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  select,
} = TSL as any;

/** 坑洞視差與坑裡的影子：沿視線往下找，p 會跟著移到坑底 */
export function pitView(S: Skin, { p, s, vUv, E, No }: Nodes) {
  const { QUIET, uPit, ctx, dentF, vP, dig } = S;
  const pv = vec2(0.0).toVar();
  const pit = float(1.0).toVar();
  if (!QUIET) {
    If(uPit.greaterThan(0.0).and(p.y.lessThan(ctx.uHeal)).and(s.greaterThan(0.12)), () => {
      const d = dentF(vUv).toVar();
      If(d.g.greaterThan(0.012), () => {
        const k = vec2(float(0.15915494).div(s), 0.31830989).toVar();
        const v = normalize(vP.sub(ctx.uCam));
        const vz = min(dot(v, p), -0.06);
        const z = d.g.mul(-0.05).toVar();
        const x = float(0.0).toVar();
        const q = vec2(dot(v, E), dot(v, No));
        const l = length(q).toVar();
        const c = float(1.0).div(l.mul(1.3).sub(vz));
        const ep = float(0.0002).add(length(vP.sub(ctx.uCam)).mul(0.0007));
        Loop(9, () => {
          const h = z.add(x.mul(vz)).add(x.mul(x).mul(l).mul(l).mul(0.5)).add(dig(d));
          If(h.lessThan(ep), () => {
            Break();
          });
          x.assign(min(x.add(h.mul(c)), 0.2));
          d.assign(dentF(vUv.add(q.mul(k).mul(x))));
        });
        pv.assign(q.mul(k).mul(x));
        p.assign(normalize(p.add(E.mul(q.x).add(No.mul(q.y)).mul(x))));
        s.assign(max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.03));
        E.assign(vec3(p.z, 0.0, p.x.negate()).div(s));
        No.assign(cross(p, E));
        const e = dot(p, ctx.uSun).toVar();
        If(e.greaterThan(0.02), () => {
          z.assign(dig(d).negate());
          const o = vec2(dot(ctx.uSun, E), dot(ctx.uSun, No)).toVar();
          l.assign(max(length(o), 0.02));
          o.mulAssign(k.div(l));
          e.divAssign(l);
          const L = min(z.negate().div(e), 0.2);
          const m = float(0.0).toVar();
          Loop({ start: 1, end: 4, type: 'int', name: 'i' }, ({ i }: any) => {
            const a0 = float(i).mul(0.3333);
            const a = L.mul(a0).mul(a0);
            m.assign(
              max(
                m,
                dig(dentF(vUv.add(pv).add(o.mul(a))))
                  .negate()
                  .sub(z)
                  .sub(a.mul(e))
                  .div(float(0.009).add(a.mul(0.2))),
              ),
            );
          });
          pit.assign(
            float(1.0).sub(
              smoothstep(0.0, 1.0, m)
                .mul(0.78)
                .mul(smoothstep(0.01, 0.1, d.g)),
            ),
          );
        });
      });
    });
  }
  return { pv, pit };
}

/** 貫穿孔：看得到內壁與對面，畫過就不再畫地表 */
export function boreView(S: Skin, { earlyHit, p, n1, outRgb, rim }: Nodes) {
  const { QUIET, ctx, vP, vnG } = S;
  if (!QUIET) {
    If(ctx.uAny.x.greaterThan(0.5), () => {
      each(8, ctx.uAny.x, (i: any) => {
        If(earlyHit.greaterThan(0.5), () => {
          Continue();
        });
        const o = ctx.uBore.element(i);
        If(o.w.lessThanEqual(0.0).or(p.y.greaterThan(ctx.uHeal)), () => {
          Continue();
        });
        const bd = ctx.uBoreD.element(i);
        const D = bd.x;
        const ax = o.xyz.toVar();
        const cc = dot(p, ax).toVar();
        If(D.greaterThanEqual(1.0).and(cc.lessThan(0.0)), () => {
          ax.assign(ax.negate());
          cc.assign(cc.negate());
        });
        If(cc.lessThan(0.9), () => {
          Continue();
        });
        const z0 = dot(vP, ax);
        const pp = vP.sub(ax.mul(z0));
        const rr = length(pp);
        const R = o.w.mul(float(0.86).add(n1.mul(0.3)));
        If(rr.lessThan(R), () => {
          const v = normalize(vP.sub(ctx.uCam));
          const vz = dot(v, ax);
          const vq = v.sub(ax.mul(vz));
          const A = dot(vq, vq).add(1e-7);
          const B = dot(pp, vq);
          const tt = B.negate()
            .add(sqrt(max(B.mul(B).sub(A.mul(rr.mul(rr).sub(R.mul(R)))), 0.0)))
            .div(A);
          const dd = tt.negate().mul(vz);
          const w = vP.add(v.mul(tt));
          const k = vnG(w.mul(46.0))
            .mul(0.6)
            .add(vnG(w.mul(120.0)).mul(0.4));
          const h = bd.y;
          If(dd.greaterThan(D.mul(2.0)), () => {
            If(D.greaterThanEqual(1.0), () => {
              Discard();
            });
            outRgb.assign(
              hot(float(0.62).add(h.mul(0.38)))
                .mul(float(0.7).add(k.mul(0.7)))
                .mul(float(0.5).add(h.mul(1.6))),
            );
            earlyHit.assign(1.0);
          }).Else(() => {
            const man = smoothstep(0.02, 0.16, dd);
            const cor = smoothstep(0.55, 0.8, dd).mul(smoothstep(1.45, 1.2, dd));
            const wl = mix(
              vec3(0.05, 0.038, 0.032)
                .mul(k.add(0.5))
                .mul(float(1.0).sub(dd.mul(6.0))),
              hot(float(0.42).add(k.mul(0.26)).add(cor.mul(0.36)).add(h.mul(0.25))).mul(
                float(0.55).add(k.mul(0.7)).add(cor),
              ),
              man,
            ).add(hot(h.mul(0.7)).mul(h).mul(0.5));
            outRgb.assign(max(wl, 0.0));
            earlyHit.assign(1.0);
          });
        }).Else(() => {
          rim.assign(max(rim, smoothstep(R.mul(2.1), R, rr).mul(float(0.35).add(bd.y.mul(0.65)))));
        });
      });
    });
  }
}

/** 冰霜蓋到哪裡 */
export function frostOn(S: Skin, { p, n1 }: Nodes) {
  const { QUIET, ctx, vnG } = S;
  const fz = float(0.0).toVar();
  if (!QUIET) {
    If(ctx.uAny.y.greaterThan(0.5), () => {
      const fn = vnG(p.mul(13.0)).sub(0.5).mul(0.13).add(n1.sub(0.5).mul(0.035)).toVar();
      each(6, ctx.uAny.y, (i: any) => {
        const o = ctx.uFz.element(i);
        If(o.w.greaterThan(0.0), () => {
          const x = acos(clamp(dot(p, o.xyz), -1.0, 1.0)).add(fn);
          fz.assign(max(fz, smoothstep(o.w, o.w.sub(0.07), x)));
        });
      });
      If(p.y.greaterThan(ctx.uHeal), () => {
        fz.assign(0.0);
      });
    });
  }
  return fz;
}

/** 焦土的顏色，坑壁有一層層的地層 */
export function ashOf(S: Skin, { n1, n3, d, d0, g, n2, uvBase }: Nodes) {
  const { QUIET, uPit, ctx } = S;
  const ash = mix(
    vec3(0.013, 0.011, 0.012),
    vec3(0.052, 0.044, 0.041),
    n1
      .mul(n3)
      .mul(1.5)
      .add(smoothstep(0.75, 0.35, d.r).mul(0.35)),
  ).toVar();
  if (!QUIET) {
    If(uPit.greaterThan(0.0).and(d0.g.greaterThan(0.03)), () => {
      const w = uPit.mul(mix(0.3, 1.0, smoothstep(0.0, 0.75, length(g)))).mul(smoothstep(0.03, 0.2, d0.g));
      const k = d0.g
        .mul(3.7)
        .add(sin(d0.g.mul(13.0)).mul(0.22))
        .add(n2.sub(0.5).mul(0.2));
      ash.addAssign(
        w
          .mul(vec3(0.046, 0.034, 0.026).add(ctx.tA.sample(uvBase).level(5.0).rgb.mul(0.055)))
          .mul(mix(0.55, 1.25, smoothstep(0.15, 0.85, abs(fract(k).mul(2.0).sub(1.0)))))
          .mul(float(0.75).add(n3.mul(0.5))),
      );
    });
  }
  return ash;
}

/** 震波掃過的光，gone 是被吹散的雲 */
export function blastRings(S: Skin, { p, n1 }: Nodes) {
  const { QUIET, ctx, vnG } = S;
  const we = vec3(0.0).toVar();
  const gone = float(1.0).toVar();
  if (!QUIET) {
    If(ctx.uAny.z.greaterThan(0.5), () => {
      each(NW, ctx.uAny.z, (i: any) => {
        const w = ctx.uWB.element(i);
        If(w.w.lessThanEqual(0.0), () => {
          Continue();
        });
        const wa = ctx.uWA.element(i);
        const x0 = acos(clamp(dot(p, wa.xyz), -1.0, 1.0))
          .sub(wa.w)
          .div(w.w);
        const f = min(length(w.rgb).mul(0.72), 1.0);
        If(x0.greaterThan(3.3), () => {
          Continue();
        });
        If(
          max(w.r, max(w.g, w.b))
            .mul(exp(x0.mul(0.42)))
            .lessThan(0.006),
          () => {
            gone.mulAssign(float(1.0).sub(f));
            Continue();
          },
        );
        const m = vnG(p.mul(9.0).add(float(i).mul(7.0)));
        const x = x0.add(m.sub(0.5).mul(2.2)).add(n1.sub(0.5).mul(0.9));
        const trail = select(
          x.lessThan(0.0),
          exp(x.mul(0.42))
            .mul(0.26)
            .mul(float(0.2).add(m.mul(n1).mul(1.3))),
          float(0.0),
        );
        we.addAssign(
          w.rgb.mul(
            exp(x.mul(x).negate().mul(3.0))
              .mul(float(0.12).add(m.mul(m).mul(m).mul(2.2)))
              .add(trail),
          ),
        );
        gone.mulAssign(float(1.0).sub(f.mul(smoothstep(0.5, -1.5, x))));
      });
    });
  }
  return { gone, we };
}

/** 熱度、地函、裂紋、餘光與爆炸照亮地面 */
export function heatGlow(S: Skin, { ht, ck, n1, n3, nr, m1, m2, t2, rim, vUv, d, n2, p, we, al, c, camLen, N }: Nodes) {
  const { QUIET, uAAA, uLavaGPU, tLava, uFrac, ctx, uCrit, vnG, uHot, vP, uXLCount, uXLB, uXLA } = S;
  const e = vec3(0.0).toVar();
  if (!QUIET) {
    If(ht.r.greaterThan(0.0), () => {
      const T = ht.r;
      const crust = smoothstep(0.0, 0.4, ck)
        .mul(float(0.5).add(n1.mul(0.5)))
        .add(n3.mul(0.25));
      const gl = T.mul(1.22)
        .sub(float(1.0).sub(T).mul(crust).mul(0.62))
        .sub(
          nr
            .mul(T)
            .mul(
              float(0.4).add(
                smoothstep(0.38, 0.62, m1.mul(0.6).add(m2.mul(0.4)).add(t2.w.sub(0.4).mul(0.5))).mul(0.58),
              ),
            ),
        );
      e.assign(hot(gl).mul(float(0.86).add(n3.mul(0.28))));
      const lum = dot(e, vec3(0.4, 0.4, 0.2));
      e.assign(
        mix(
          e,
          vec3(0.34, 0.17, 1.25)
            .mul(lum)
            .mul(0.95)
            .add(vec3(0.5, 0.42, 0.7).mul(pow(max(T, 0.0), 6.0))),
          smoothstep(0.02, 0.55, ht.g).mul(0.92),
        ),
      );
    });
    If(rim.greaterThan(0.0), () => {
      e.addAssign(hot(rim.mul(0.95)).mul(rim));
    });
    // D6 GPU Compute 零延遲熔岩熱擴散脈紋與白熱彈坑餘輝（純視覺疊加，100% 保留原版確定性傷痕）
    If(uAAA.greaterThan(0.5).and(uLavaGPU.greaterThan(0.5)), () => {
      // 這張圖一格在低空有好幾公尺寬：取樣位置用近看的雜訊推歪，邊緣才像岩漿而不是一格一格
      const lu = vUv.add(vec2(m1.sub(0.5), m2.sub(0.5)).mul(vec2(0.0035, 0.007)));
      const lv = tLava.sample(vec2(fract(lu.x), lu.y)).level(0.0);
      If(lv.a.greaterThan(0.01), () => {
        // 原版的傷痕熱度已經畫過坑裡的白熱，這層只補「剛打完，周圍地表還在發紅」：溫度壓在橘紅以下，只從裂隙透出來
        const glow = clamp(lv.r.mul(0.34).add(lv.b.mul(0.16)), 0.0, 0.5);
        const seam = float(1.0)
          .sub(smoothstep(0.02, 0.3, ck))
          .mul(0.75)
          .add(0.12);
        e.addAssign(
          hot(glow.mul(float(0.7).add(n1.mul(0.6))))
            .mul(seam)
            .mul(0.35),
        );
        e.addAssign(
          hot(float(0.3).add(min(lv.g, 1.0).mul(0.28)))
            .mul(smoothstep(0.15, 0.9, lv.g))
            .mul(float(1.0).sub(smoothstep(0.0, 0.09, ck)))
            .mul(0.5),
        );
      });
    });
    const man = smoothstep(0.62, 1.0, d.g)
      .mul(float(1.0).sub(smoothstep(0.0, 0.3, ck.add(n1.mul(0.12)))))
      .mul(uFrac);
    e.addAssign(
      hot(float(0.42).add(sin(ctx.uTime.mul(1.3).add(n2.mul(9.0))).mul(0.12)))
        .mul(man)
        .mul(0.9),
    );
    If(uFrac.add(uCrit).greaterThan(0.0), () => {
      const n0 = vnG(p.mul(2.6).add(3.0));
      const m = smoothstep(n0.mul(0.95), n0.mul(0.95).add(0.22), uFrac.mul(1.18));
      const ln = m.mul(float(1.0).sub(smoothstep(0.0, float(0.022).add(uFrac.mul(0.062)).add(uCrit.mul(0.24)), ck)));
      e.addAssign(
        vec3(1.5, 0.5, 0.09)
          .mul(ln)
          .mul(float(0.95).add(sin(ctx.uTime.mul(2.2).add(n0.mul(22.0))).mul(0.4)))
          .mul(uFrac.add(0.5))
          .mul(float(1.0).add(uCrit.mul(5.0))),
      );
      e.addAssign(vec3(1.6, 0.7, 0.25).mul(uCrit).mul(uCrit).mul(0.8));
    });
    e.addAssign(we.mul(vec3(0.3).add(al.mul(1.6))));
    If(uHot.greaterThan(0.0), () => {
      c.addAssign(
        al
          .mul(2.4)
          .add(ctx.uAir.mul(0.045))
          .mul(ctx.ember(vUv))
          .mul(float(1.0).sub(smoothstep(0.0, 0.35, ht.r)))
          .mul(mix(0.3, 1.0, smoothstep(1.1, 1.8, camLen))),
      );
    });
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
              .mul(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0))
              .div(float(1.0).add(q.mul(la.w))),
          );
        });
      });
    });
    // Phase 2E #2：24 盞擴充動態戰場點光（多發飛彈、轟炸火球同時照亮地表）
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
                .mul(0.58)
                .mul(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0))
                .div(float(1.0).add(q.mul(la.w))),
            );
          });
        });
      });
  }
  return e;
}
