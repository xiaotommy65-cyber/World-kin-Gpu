/* ───────────── 雲圖：各型星球的雲 ───────────── */
import * as TSL from 'three/tsl';
import { passUV, square } from '../../helpers';
import { fbm, fbr, h33, rdg } from '../../lib/noise';
import { dirOf } from './kit';
import type { Skin } from './kit';

const {
  If,
  Loop,
  float,
  int,
  vec3,
  vec4,
  abs,
  exp,
  log,
  sin,
  cos,
  acos,
  atan,
  dot,
  cross,
  normalize,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  select,
} = TSL as any;

/** 雲的厚薄、高低，B、A 放坡度 */
export function cloudPass(S: Skin) {
  const { uSeed, uType, tilt, deck, uAAA } = S;
  const p = dirOf(passUV());
  const q = p.mul(1.55).add(uSeed);
  const lat = abs(p.y);
  const w = vec3(fbm(q.mul(1.3), int(4)), fbm(q.mul(1.3).add(7.7), int(4)), fbm(q.mul(1.3).sub(5.1), int(4))).sub(0.5);

  if (uType === 3) {
    return vec4(0.0, 0.5, tilt(p));
  }
  if (uType === 5) {
    const u = vec3(p.x, p.y.mul(2.0), p.z).mul(2.3).add(uSeed.mul(2.0));
    const k = vec3(fbm(u, int(4)), fbm(u.add(5.0), int(4)), fbm(u.sub(5.0), int(4))).sub(0.5);
    const dk = deck(
      fbr(u.mul(1.5).add(k.mul(2.4)), int(5))
        .add(fbm(p.mul(1.7).add(uSeed), int(3)).sub(0.5).mul(0.5))
        .sub(0.06),
      p,
      p,
      k,
    );
    const v = dk.x.mul(0.9).toVar();
    const ey = float(1.0).toVar();
    const st = float(0.0).toVar();
    Loop(5, ({ i }: any) => {
      const fi = float(i);
      const h = h33(uSeed.add(fi.mul(3.7)));
      const sg = select(i.bitAnd(1).equal(0), float(1.0), float(-1.0));
      const lo = fi.mul(1.2566).add(h.x.mul(0.7));
      const la = sg.mul(float(0.16).add(h.y.mul(0.42)));
      const R = select(i.equal(0), float(0.5), float(0.2).add(h.z.mul(0.24)));
      const a = vec3(cos(lo).mul(cos(la)), sin(la), sin(lo).mul(cos(la)));
      const X = normalize(cross(a, vec3(0.0, 1.0, 0.0)));
      const Y = cross(X, a);
      const r = acos(clamp(dot(p, a), -1.0, 1.0))
        .div(R)
        .toVar();
      If(r.lessThanEqual(1.7), () => {
        r.mulAssign(
          float(1.0).add(
            fbm(p.mul(9.0).add(k.mul(2.0)), int(4))
              .sub(0.5)
              .mul(0.35),
          ),
        );
        const th = atan(dot(p, Y), dot(p, X)).mul(sg);
        const sp = th
          .mul(2.0)
          .add(log(r.add(0.03)).mul(5.2))
          .add(
            fbm(p.mul(16.0).add(k.mul(3.0)), int(5))
              .sub(0.5)
              .mul(2.6),
          );
        const arm = float(0.5).add(cos(sp).mul(0.5));
        const l3 = th.add(log(r.add(0.03)).mul(2.6));
        const fine = fbm(vec3(cos(l3).mul(3.0), sin(l3).mul(3.0), r.mul(16.0)), int(5));
        const den0 = exp(r.mul(r).negate().mul(2.1))
          .mul(mix(1.0, smoothstep(0.15, 0.95, arm), smoothstep(0.1, 0.55, r)))
          .mul(float(0.55).add(fine.mul(0.8)));
        const den = smoothstep(0.1, 0.62, den0);
        st.assign(max(st, den));
        v.assign(max(v.mul(smoothstep(0.5, 1.4, r)), den));
        ey.assign(min(ey, smoothstep(0.035, 0.075, r)));
      });
    });
    return vec4(
      v.mul(ey),
      mix(dk.y, clamp(fbm(u.mul(6.0).add(k), int(5)).mul(0.7).add(v.mul(0.35)), 0.0, 1.0), st),
      tilt(p),
    );
  }
  if (uType === 9) {
    const y = p.y.add(fbm(p.mul(2.2).add(uSeed), int(5)).sub(0.5).mul(0.16));
    const b = fbm(vec3(p.x.mul(2.0), y.mul(9.0), p.z.mul(2.0)).add(uSeed).add(w.mul(2.0)), int(6));
    const f = fbm(p.mul(vec3(9.0, 30.0, 9.0)).add(w.mul(8.0)), int(5));
    return vec4(
      clamp(float(0.66).add(b.sub(0.5).mul(0.42)).add(f.sub(0.5).mul(0.2)).add(lat.mul(0.1)), 0.0, 1.0),
      clamp(float(0.5).add(f.sub(0.5).mul(0.7)), 0.0, 1.0),
      tilt(p),
    );
  }
  if (uType === 11) {
    const A = acos(clamp(p.x, -1.0, 1.0));
    const th = atan(p.z, p.y);
    const sp = th
      .mul(2.0)
      .add(log(A.add(0.06)).mul(3.4))
      .add(fbm(p.mul(7.0).add(uSeed), int(5)).sub(0.5).mul(3.6));
    const n = fbr(p.mul(5.0).add(w.mul(3.0)).add(uSeed), int(7));
    const arm = smoothstep(0.1, 1.0, float(0.5).add(cos(sp).mul(0.5)));
    const cy = smoothstep(0.1, 0.24, A)
      .mul(smoothstep(0.8, 0.3, A))
      .mul(arm)
      .mul(smoothstep(0.4, 0.66, n))
      .mul(0.85);
    const ri = smoothstep(0.95, 1.25, A)
      .mul(smoothstep(1.95, 1.5, A))
      .mul(
        smoothstep(
          0.52,
          0.74,
          fbr(
            p
              .mul(vec3(5.0, 8.0, 8.0))
              .add(w.mul(4.0))
              .add(uSeed.mul(2.0)),
            int(7),
          ),
        ),
      )
      .mul(0.95);
    return vec4(max(cy, ri), clamp(fbm(p.mul(17.0).add(w.mul(5.0)), int(5)), 0.0, 1.0), tilt(p));
  }
  // 一般星球的雲
  const c = p.toVar();
  Loop(6, ({ i }: any) => {
    const a = normalize(h33(uSeed.add(float(i).mul(3.7))).sub(0.5));
    const d = float(1.0).sub(dot(c, a));
    const t = select(i.bitAnd(1).equal(0), float(1.0), float(-1.0))
      .mul(2.6)
      .mul(exp(d.negate().mul(70.0)));
    c.assign(
      c
        .mul(cos(t))
        .add(cross(a, c).mul(sin(t)))
        .add(a.mul(dot(a, c)).mul(float(1.0).sub(cos(t)))),
    );
  });
  const u = vec3(c.x, c.y.mul(1.9), c.z).mul(2.1).add(uSeed.mul(2.0));
  const k = vec3(fbm(u, int(4)), fbm(u.add(5.0), int(4)), fbm(u.sub(5.0), int(4))).sub(0.5);
  const x = fbr(u.mul(1.4).add(k.mul(2.2)), int(5)).add(fbr(c.mul(1.7).add(uSeed), int(3)).sub(0.5).mul(0.5));
  const ci = smoothstep(
    0.5,
    0.9,
    fbr(vec3(c.x.mul(5.0), c.y.mul(17.0), c.z.mul(5.0)).add(k.mul(3.0)).add(uSeed.mul(3.0)), int(5)).add(
      x.sub(0.5).mul(0.6),
    ),
  ).mul(0.36);
  // T3 高空細絲狀信風捲雲（僅於 uAAA > 0.5 計算，WebGL2 零負擔）
  const cirrus = float(0.0).toVar();
  If(uAAA.greaterThan(0.5), () => {
    const cirrusRaw = rdg(vec3(c.x.mul(8.5), c.y.mul(26.0), c.z.mul(8.5)).add(k.mul(3.8)).add(uSeed.mul(2.7)), int(4));
    cirrus.assign(
      square(smoothstep(0.56, 0.92, cirrusRaw))
        .mul(smoothstep(0.28, 0.68, x))
        .mul(0.34),
    );
  });
  const d = deck(x, c, p, k);
  return vec4(max(d.x, max(ci, cirrus)), d.y, tilt(p));
}
