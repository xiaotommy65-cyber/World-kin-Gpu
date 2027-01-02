/* ───────────── 特殊恆星：黑洞、脈衝星、白矮星、磁星 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { aaaU } from '../../js/aaa';
import * as Sim from '../../sim/index';
import { makeNodeMat, positionLocal, refTex2D, refTexCube, refU, square } from '../helpers';
import { makeHeavenLib } from '../lib/heaven';
import { fbm, rdg, vn } from '../lib/noise';

const {
  Fn,
  If,
  Loop,
  Break,
  Discard,
  float,
  int,
  ivec2,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  fract,
  abs,
  sign,
  sqrt,
  inverseSqrt,
  pow,
  exp,
  sin,
  cos,
  atan,
  dot,
  cross,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  cameraWorldMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  varying,
} = TSL as any;

/** 9. 奇特恆星（blackhole / pulsar / dwarf / magnetar） */
export function createExoMat(kind: 'hole' | 'pulsar' | 'dwarf' | 'magnetar', U: Record<string, any>) {
  const uSz = refU(U.uSz, 'float');
  const uO = refU(U.uO, 'vec3');
  const uAx = refU(U.uAx, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uX = refU(U.uX, 'vec4');

  const vR = varying(vec3(0.0), 'vExoR');

  const vert = Fn(() => {
    const m = modelViewMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
    m.xy.addAssign(positionLocal.xy.mul(uSz));
    vR.assign(mat3(cameraWorldMatrix).mul(m.xyz));
    return cameraProjectionMatrix.mul(m);
  })();

  let frag: any;

  if (kind === 'hole') {
    const tK = refTexCube(U.tK);
    const t0 = refTex2D(U.t0);
    const t1 = refTex2D(U.t1);
    const uDeep = refU(U.uDeep, 'float');
    const uMix = refU(U.uMix, 'float');
    const uPath = refTex2D(U.uPath);
    const uTurn = refTex2D(U.uTurn);
    const { heaven } = makeHeavenLib(tK, uDeep, U);

    const FAR = 15.0;
    const EDGE = 2.5980762;
    const WB = 15.5264;
    const COLS = Sim.COLS;
    const ROWS = Sim.ROWS;

    const rowOf: any = Fn(([B]: any) => {
      const d = B.sub(EDGE);
      return float(0.5).add(
        float(0.5)
          .mul(sign(d))
          .mul(pow(abs(d).div(select(d.lessThan(0.0), float(EDGE), float(WB - EDGE))), 0.33333333)),
      );
    });

    const at: any = Fn(([s, x]: any) => {
      const z = vec2(COLS, ROWS);
      return uPath
        .sample(
          vec2(clamp(x, 0.0, 1.0), s)
            .mul(z.sub(1.0))
            .add(0.5)
            .div(z),
        )
        .level(0.0).rg;
    });

    frag = Fn(() => {
      const v = normalize(vR);
      const p = uO.toVar();
      const b = dot(p, v).toVar();
      const q0 = b
        .mul(b)
        .sub(dot(p, p))
        .add(FAR * FAR);
      If(q0.lessThan(0.0), () => {
        Discard();
      });
      const sq = sqrt(max(q0, 0.0)).toVar();
      const en = b.negate().sub(sq);
      const ins = en.lessThanEqual(0.0).toVar();
      If(ins.not(), () => {
        p.addAssign(v.mul(en));
      }).ElseIf(b.negate().add(sq).lessThan(0.0), () => {
        Discard();
      });

      const imp = length(uO.sub(v.mul(b)));
      const r = length(p);
      const u = float(1.0).div(r);
      const B = inverseSqrt(
        max(
          float(1.0)
            .div(max(imp.mul(imp), 1e-6))
            .sub(u.mul(u).mul(u)),
          1.0 / (WB * WB),
        ),
      );
      const s = rowOf(B);
      const k = s.mul(ROWS - 1);
      const i0 = int(min(k, float(ROWS - 2)));
      const fall = B.lessThan(EDGE).toVar();

      const a0 = uTurn.load(ivec2(i0, int(0))).r.toVar();
      const a1 = uTurn.load(ivec2(i0.add(int(1)), int(0))).r.toVar();
      const mid = float(Math.floor(ROWS / 2) - 0.5);
      If(
        float(i0)
          .lessThan(mid)
          .and(float(i0.add(int(1))).greaterThan(mid)),
        () => {
          If(fall, () => {
            a1.assign(a0);
          }).Else(() => {
            a0.assign(a1);
          });
        },
      );

      const T0 = atan(
        sqrt(
          max(
            float(1.0)
              .div(B.mul(B))
              .sub(1.0 / (FAR * FAR))
              .add(1.0 / (FAR * FAR * FAR)),
            0.0,
          ),
        ),
        float(1.0 / FAR),
      );
      const E = mix(a0, a1, k.sub(float(i0)))
        .add(select(fall, float(0.0), T0.mul(2.0)))
        .toVar();
      const f0 = float(0.0).toVar();
      const dir = float(1.0).toVar();
      const end = E.toVar();

      const X = p.mul(u);
      const Y0 = v.sub(X.mul(dot(v, X)));
      const Y = Y0.mul(inverseSqrt(max(dot(Y0, Y0), 1e-12)));

      If(ins, () => {
        const t = atan(dot(v, X).negate(), dot(v, Y));
        const lo = float(0.0).toVar();
        const hi = float(1.0).toVar();
        const back = fall.and(t.lessThan(0.0));
        Loop(8, () => {
          const m = lo.add(hi).mul(0.5).toVar();
          const av = at(s, m);
          If(select(fall, av.x.lessThan(u), av.y.greaterThan(t)), () => {
            lo.assign(m);
          }).Else(() => {
            hi.assign(m);
          });
        });
        const aLo = at(s, lo);
        const cHi = at(s, hi);
        const g = select(
          fall,
          u.sub(aLo.x).div(max(cHi.x.sub(aLo.x), 1e-6)),
          aLo.y.sub(t).div(max(aLo.y.sub(cHi.y), 1e-6)),
        );
        f0.assign(mix(lo, hi, clamp(g, 0.0, 1.0)).mul(E));
        If(back, () => {
          dir.assign(-1.0);
          end.assign(f0);
          fall.assign(false);
        }).Else(() => {
          end.assign(E.sub(f0));
        });
      });

      const col = vec3(0.0).toVar();
      const e1 = normalize(cross(uAx, vec3(0.0, 0.0, 1.0)));
      const e2 = cross(uAx, e1);
      const T = float(1.0).toVar();
      const cr = float(1.0).toVar();
      const h = atan(dot(X, uAx).negate(), dot(Y, uAx)).toVar();
      If(h.lessThan(0.0), () => {
        h.addAssign(3.14159265);
      });

      Loop(2, () => {
        If(h.greaterThan(end), () => {
          Break();
        });
        const av = at(s, f0.add(dir.mul(h)).div(max(E, 1e-6)));
        const R = float(1.0).div(max(av.x, 1e-5));
        const n = X.mul(cos(h)).add(Y.mul(sin(h)));
        const t = Y.mul(cos(h)).sub(X.mul(sin(h)));
        const c = n.mul(R);
        const w = t.mul(cos(av.y)).sub(n.mul(dir).mul(sin(av.y)));
        If(R.greaterThan(2.3).and(R.lessThan(8.0)), () => {
          const x = clamp(R.sub(2.3).div(5.7), 0.0, 1.0);
          const ang = atan(dot(c, e2), dot(c, e1)).add(uTime.mul(5.0).div(pow(R, 1.5)));
          const kv = vec2(cos(ang), sin(ang));
          const nn = fbm(vec3(kv.mul(R).mul(0.9), R.mul(2.6)), int(4))
            .mul(0.65)
            .add(vn(vec3(kv.mul(1.5), R.mul(7.0))).mul(0.35));
          const d = smoothstep(0.0, 0.07, x)
            .mul(float(1.0).sub(x))
            .mul(sqrt(max(float(1.0).sub(x), 0.0)))
            .mul(smoothstep(0.18, 0.75, nn.add(float(1.0).sub(x).mul(0.25))));
          const be = float(0.62).div(sqrt(max(R.sub(1.0), 0.3)));
          const dp = float(1.0).div(float(1.0).add(be.mul(dot(normalize(cross(uAx, c)), w))));
          const cl = mix(
            vec3(1.7, 1.5, 1.35),
            mix(vec3(2.0, 0.86, 0.28), vec3(0.8, 0.14, 0.05), smoothstep(0.3, 1.0, x)),
            smoothstep(0.0, 0.32, x),
          );
          col.addAssign(
            T.mul(cr)
              .mul(cl)
              .mul(d)
              .mul(0.5)
              .mul(dp.mul(dp).mul(dp))
              .mul(sqrt(max(float(1.0).sub(float(1.0).div(R)), 0.0))),
          );
          T.mulAssign(float(1.0).sub(min(d.mul(1.15), 0.96)));
        });
        cr.assign(smoothstep(0.06, 0.42, abs(imp.sub(2.6))).mul(0.9));
        h.addAssign(3.14159265);
      });

      const ed = smoothstep(14.6, 9.0, imp);
      const al = float(1.0).toVar();
      If(fall.not(), () => {
        const g = end.add(1.5707963).sub(T0);
        const n = X.mul(cos(g)).add(Y.mul(sin(g)));
        col.addAssign(
          T.mul(heaven(n, t0, t1, uMix))
            .mul(ed)
            .mul(smoothstep(2.6, 2.95, imp)),
        );
        al.assign(float(1.0).sub(T.mul(float(1.0).sub(ed))));
      });
      // B3 銀河黑洞臨界愛因斯坦光子環銳化（AAA 模式下增強 2.61Rs 處白金多普勒細環）
      const photonRing = exp(square(imp.sub(2.62).mul(13.0)).negate()).mul(refU(aaaU.uAAA, 'float'));
      col.addAssign(vec3(1.55, 1.32, 0.96).mul(photonRing).mul(0.85));
      If(dot(col, col).lessThan(1e6).not(), () => {
        col.assign(vec3(0.0));
      });
      return vec4(col, al);
    })();
  } else if (kind === 'pulsar') {
    frag = Fn(() => {
      const d = normalize(vR);
      const e1 = normalize(cross(uAx, vec3(0.0, 0.0, 1.0)));
      const e2 = cross(uAx, e1);
      const w = uTime.mul(2.4);
      const b = normalize(
        uAx.mul(0.72).add(
          e1
            .mul(cos(w))
            .add(e2.mul(sin(w)))
            .mul(0.7),
        ),
      );
      const ob = dot(uO, b);
      const od = dot(uO, d);
      const a = dot(b, d);
      const q = max(float(1.0).sub(a.mul(a)), 0.02);
      const t = max(a.mul(ob).sub(od).div(q), 0.0);
      const s = ob.add(a.mul(t));
      const z = length(uO.add(d.mul(t)).sub(b.mul(s)));
      const W = float(0.34).add(abs(s).mul(0.022));
      const n = float(0.7).add(vn(vec3(abs(s).mul(0.5).sub(uTime.mul(9.0)), z.mul(2.0), 1.0)).mul(0.6));
      const f = exp(z.mul(z).negate().div(W.mul(W)))
        .div(sqrt(q))
        .mul(exp(abs(s).negate().div(26.0)))
        .mul(smoothstep(0.6, 2.0, abs(s)))
        .mul(n);
      const c = vec3(0.42, 0.72, 1.5)
        .mul(f)
        .mul(0.75)
        .add(
          vec3(0.6, 0.8, 1.2)
            .mul(exp(z.mul(z).negate().div(W.mul(W).mul(0.08))))
            .mul(exp(abs(s).negate().div(18.0)))
            .mul(smoothstep(0.6, 2.0, abs(s)))
            .mul(1.6),
        )
        .toVar();
      const P = uO.sub(d.mul(od));
      const im = length(P);
      const eq = abs(dot(P, uAx));
      c.addAssign(
        vec3(0.25, 0.4, 1.0)
          .mul(exp(im.negate().mul(0.42)))
          .mul(0.4)
          .add(
            vec3(0.35, 0.3, 1.0)
              .mul(exp(im.sub(9.0).div(3.5).mul(im.sub(9.0).div(3.5)).negate()))
              .mul(exp(eq.negate().mul(0.5)))
              .mul(0.35)
              .mul(float(0.4).add(vn(P.mul(0.7).add(uTime.mul(0.6))))),
          ),
      );
      const cb = dot(P, b).div(max(im, 0.01));
      const L = im.div(max(float(1.0).sub(cb.mul(cb)), 0.02));
      const g = float(0.0).toVar();
      Loop(4, ({ i }: any) => {
        const fi = float(i);
        const r = float(3.4).add(fi.mul(2.7)).add(fi.mul(fi).mul(0.55));
        const wd = r.mul(0.05).add(im.mul(0.02));
        const arg = L.sub(r).div(wd);
        g.addAssign(exp(arg.mul(arg).negate()).mul(exp(fi.negate().mul(0.42))));
      });
      c.addAssign(
        vec3(0.3, 0.5, 1.35)
          .mul(g)
          .mul(smoothstep(1.1, 2.4, im))
          .mul(smoothstep(26.0, 9.0, im))
          .mul(float(0.55).add(vn(P.mul(0.8).sub(uTime.mul(1.4))).mul(0.55)))
          .mul(0.42),
      );
      return vec4(c.mul(smoothstep(62.0, 30.0, im)).mul(mix(0.42, 1.0, smoothstep(12.0, 45.0, length(uO)))), 0.0);
    })();
  } else if (kind === 'dwarf') {
    frag = Fn(() => {
      const d = normalize(vR);
      const c = vec3(0.0).toVar();
      const od = dot(uO, d);
      const al = float(0.0).toVar();
      const im2 = max(dot(uO, uO).sub(od.mul(od)), 0.0);
      const ts = select(
        im2.lessThan(1.0).and(od.lessThan(0.0)),
        od.negate().sub(sqrt(max(float(1.0).sub(im2), 0.0))),
        float(1e9),
      );
      const im = sqrt(im2);
      const e1 = normalize(cross(uAx, vec3(0.0, 0.0, 1.0)));
      const e2 = cross(uAx, e1);

      const dn = dot(d, uAx);
      const t = dot(uO, uAx)
        .negate()
        .div(select(abs(dn).lessThan(1e-4), float(1e-4), dn));
      If(t.greaterThan(0.0).and(t.lessThan(ts)), () => {
        const P = uO.add(d.mul(t));
        const R = length(P);
        If(R.greaterThan(11.0).and(R.lessThan(64.0)), () => {
          const x = R.sub(11.0).div(53.0);
          const A = atan(dot(P, e2), dot(P, e1));
          const w = float(9.0).div(pow(R, 1.5));
          const dens = float(0.0).toVar();
          const cl = float(0.0).toVar();
          Loop(2, ({ i }: any) => {
            const fi = float(i);
            const ph = fract(uTime.div(40.0).add(fi.mul(0.5)));
            const ang = A.sub(w.mul(ph.sub(0.5)).mul(40.0));
            const k = vec2(cos(ang), sin(ang));
            const n = fbm(vec3(k.mul(R).mul(0.16), R.mul(1.1).add(fi.mul(9.0))), int(5))
              .mul(0.62)
              .add(vn(vec3(k.mul(2.2), R.mul(3.1))).mul(0.38));
            dens.addAssign(n.mul(float(1.0).sub(abs(ph.mul(2.0).sub(1.0)))));
          });
          const gr = float(0.55).add(vn(vec3(R.mul(1.9), 3.0, 1.0)).mul(0.45));
          const gap = smoothstep(0.02, 0.05, abs(x.sub(0.34))).mul(smoothstep(0.01, 0.03, abs(x.sub(0.62))));
          dens.assign(
            smoothstep(0.3, 0.72, dens)
              .mul(gr)
              .mul(gap)
              .mul(smoothstep(0.0, 0.05, x))
              .mul(smoothstep(1.0, 0.62, x)),
          );
          Loop(4, ({ i }: any) => {
            const fi = float(i);
            const r0 = float(20.0).add(fi.mul(8.7));
            const a0 = A.sub(uTime.mul(9.0).div(pow(r0, 1.5))).sub(fi.mul(2.1));
            const a = a0.sub(float(6.2831853).mul(floor(a0.div(6.2831853))));
            const a2 = select(a.greaterThan(5.6), float(0.0), a);
            const tl = select(
              a.greaterThan(5.6),
              exp(float(6.2831853).sub(a).negate().mul(40.0)),
              exp(a.negate().mul(2.1)),
            );
            const z = R.sub(r0)
              .sub(sin(a2.mul(3.0)).mul(a2).mul(0.25))
              .div(float(0.35).add(a2.mul(0.55)));
            cl.addAssign(
              tl.mul(exp(z.mul(z).negate())).mul(float(0.5).add(vn(vec3(a.mul(13.0), R.mul(2.5), fi)).mul(0.8))),
            );
          });
          const o = clamp(
            dens
              .mul(0.85)
              .add(cl)
              .mul(min(float(1.0).div(max(abs(dn), 0.12)), 3.0)),
            0.0,
            1.0,
          );
          const lit = mix(vec3(0.66, 0.5, 0.37), vec3(0.46, 0.54, 0.68), smoothstep(0.1, 0.8, x))
            .mul(
              float(0.3)
                .add(pow(max(dot(d, normalize(P).negate()), 0.0), 3.0).mul(1.1))
                .add(exp(x.negate().mul(3.0)).mul(0.5)),
            )
            .mul(float(18.0).div(R.mul(0.55).add(9.0)));
          c.addAssign(lit.mul(o).mul(float(0.55).add(dens.mul(0.6)).add(cl.mul(1.1))));
          al.assign(o.mul(0.82));
        });
      });

      Loop({ start: 0, end: 2, type: 'int', name: 'k' }, ({ k }: any) => {
        const is0 = k.equal(int(0));
        const r = uX.x.mul(select(is0, float(1.0), float(0.66)));
        const sq = select(is0, float(0.8), float(0.62));
        const ax = select(is0, uAx, normalize(uAx.add(vec3(0.5, -0.1, 0.3))));
        const o0 = uO.div(max(r, 1e-4));
        const o = o0.add(ax.mul(dot(o0, ax)).mul(sq.sub(1.0)));
        const v = d.add(ax.mul(dot(d, ax)).mul(sq.sub(1.0)));
        const a = dot(v, v);
        const b = dot(o, v);
        const g0 = b.mul(b).sub(a.mul(dot(o, o).sub(1.0)));
        If(g0.greaterThan(0.0), () => {
          const g = sqrt(g0);
          const pe = o.sub(v.mul(b).div(a));
          const bi = length(pe);
          const fk = float(k).mul(7.0);
          const ur = pe.div(max(bi, 0.02));
          const ray = fbm(ur.mul(4.6).add(fk), int(4));
          const ray2 = vn(ur.mul(21.0).add(fk));
          const ins = select(dot(o, o).lessThan(1.0), float(0.55), float(1.0));
          Loop({ start: 0, end: 2, type: 'int', name: 's' }, ({ s }: any) => {
            const tt = b
              .negate()
              .add(select(s.equal(int(0)), g.negate(), g))
              .div(a);
            If(tt.greaterThan(0.0).and(tt.mul(r).lessThanEqual(ts)), () => {
              const P = o.add(v.mul(tt));
              const Q = P.mul(1.7).add(
                vec3(vn(P.mul(2.6).add(fk)), vn(P.mul(2.6).add(7.0)), vn(P.mul(2.6).sub(7.0)))
                  .sub(0.5)
                  .mul(0.9),
              );
              const f = fbm(Q.add(fk), int(5));
              const z = rdg(Q.mul(1.6).add(fk), int(5));
              const bb = bi.mul(float(1.02).add(f.mul(0.34).mul(float(0.5).add(ray))));
              const lim = smoothstep(1.0, 0.75, bi)
                .mul(0.05)
                .add(smoothstep(0.18, 0.74, bb).mul(smoothstep(1.0, 0.7, bb)));
              const e = smoothstep(0.22, 0.75, f)
                .mul(float(0.35).add(z.mul(z).mul(1.1)))
                .mul(float(0.45).add(ray.mul(0.9)).add(ray2.mul(0.35)));
              const colA = select(is0, vec3(0.95, 0.13, 0.12), vec3(0.06, 0.46, 0.5));
              const colB = select(is0, vec3(1.0, 0.5, 0.24), vec3(0.34, 0.86, 0.78));
              c.addAssign(
                mix(colA, colB, clamp(z.mul(1.3).mul(float(1.2).sub(bb)), 0.0, 1.0))
                  .mul(e)
                  .mul(lim)
                  .mul(select(is0, float(0.62), float(0.7)))
                  .mul(ins)
                  .mul(float(1.0).sub(al)),
              );
            });
          });
        });
      });

      c.addAssign(
        vec3(0.55, 0.75, 1.15)
          .mul(
            exp(im.negate().mul(0.8))
              .mul(0.45)
              .add(float(0.05).div(float(1.0).add(im.mul(0.35)))),
          )
          .mul(select(ts.lessThan(1e8), float(0.25), float(1.0)))
          .mul(smoothstep(60.0, 20.0, im)),
      );
      If(dot(c, c).lessThan(1e6).not(), () => {
        c.assign(vec3(0.0));
      });
      return vec4(c, al);
    })();
  } else {
    // magnetar
    frag = Fn(() => {
      const d = normalize(vR);
      const od = dot(uO, d);
      const P = uO.sub(d.mul(od));
      const im = length(P);
      const fl = uX.z;
      const ag = uX.y;
      const c = vec3(0.3, 0.95, 0.6)
        .mul(
          exp(im.negate().mul(0.9))
            .mul(0.32)
            .add(exp(im.negate().mul(0.22)).mul(0.06)),
        )
        .toVar();
      const u = P.div(max(im, 1e-3));
      const n = fbm(u.mul(2.6).add(vec3(0.0, ag.mul(0.5), 0.0)), int(4));
      c.addAssign(
        vec3(1.35, 0.3, 0.3)
          .mul(exp(im.negate().div(float(1.2).add(fl.mul(1.9)))))
          .mul(fl)
          .mul(float(0.25).add(n.mul(n).mul(1.3))),
      );
      const rw = float(1.2).add(ag.mul(11.0).mul(exp(ag.negate().mul(0.1))));
      const wd = rw.mul(0.1).add(0.35);
      const z = im.sub(rw).div(wd);
      const fd = exp(ag.negate().mul(0.75)).mul(step(ag, 8.0));
      c.addAssign(
        vec3(1.25, 0.38, 0.36)
          .mul(
            exp(z.mul(z).negate())
              .mul(float(0.35).add(smoothstep(0.35, 0.75, n).mul(1.2)))
              .add(exp(z.mul(z).negate().mul(22.0)).mul(0.55)),
          )
          .mul(fd),
      );
      c.addAssign(
        vec3(0.9, 0.25, 0.22)
          .mul(fd)
          .mul(0.2)
          .mul(smoothstep(rw, rw.mul(0.3), im))
          .mul(float(0.4).add(n)),
      );
      If(od.greaterThan(0.0), () => {
        c.assign(vec3(0.0));
      });
      return vec4(c.mul(smoothstep(44.0, 24.0, im)), 0.0);
    })();
  }

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
