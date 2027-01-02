/* ───────────── 岩石與冰的星球：熔岩、冰、荒岩、結晶、隕擊、濃霧、多孔 ───────────── */
import * as TSL from 'three/tsl';
import { GFX } from '../../../js/core';
import { square } from '../../helpers';
import { fbm, h33, rdg, vn } from '../../lib/noise';
import type { Nodes, Skin } from './kit';

const {
  If,
  Loop,
  float,
  int,
  vec3,
  abs,
  pow,
  exp,
  sin,
  cos,
  acos,
  atan,
  dot,
  cross,
  length,
  normalize,
  max,
  clamp,
  mix,
  step,
  smoothstep,
} = TSL as any;

/** 1 熔岩 */
export function lavaLand(
  S: Skin,
  { q, w, c, ck, al, p, wat, h, wr, st, ao, rv, rl, pop, clus, city, pts, road }: Nodes,
) {
  const { uAAA } = S;
  const mt = rdg(q.mul(3.0).add(w), int(7));
  const sea = float(1.0).sub(smoothstep(0.435, 0.45, c));
  const riv = float(1.0).sub(smoothstep(0.02, 0.14, ck.add(mt.sub(0.4).mul(0.3))));
  // T1 熔岩星 AAA：黑曜玄武岩冷卻殼層理＋細銳地幔熔岩裂隙
  const basaltCrack = float(1.0)
    .sub(smoothstep(0.0, 0.065, ck))
    .mul(uAAA);
  al.assign(
    mix(vec3(0.032, 0.024, 0.024), vec3(0.15, 0.045, 0.024), smoothstep(0.4, 0.7, fbm(q.mul(2.4).add(9.0), int(6)))),
  );
  al.assign(mix(al, vec3(0.2, 0.15, 0.12), smoothstep(0.6, 0.9, mt).mul(0.6)));
  al.assign(mix(al, vec3(0.015, 0.013, 0.016), basaltCrack.mul(0.45)));
  al.mulAssign(float(0.6).add(fbm(p.mul(42.0), int(4)).mul(0.7)));
  wat.assign(
    max(
      sea.mul(float(0.55).add(smoothstep(0.12, 0.0, ck).mul(0.45))),
      max(riv.mul(0.75).mul(smoothstep(0.62, 0.45, c)), basaltCrack.mul(0.55)),
    ),
  );
  h.assign(
    float(0.3)
      .add(c.sub(0.43).mul(1.1).mul(float(1.0).sub(sea)))
      .add(mt.mul(0.28).mul(float(1.0).sub(sea))),
  );
  If(wr, () => {
    al.assign(mix(al, vec3(0.17, 0.125, 0.1), st.mul(0.5)).mul(ao));
    wat.assign(
      max(
        sea.mul(float(0.55).add(smoothstep(0.12, 0.0, ck).mul(0.45))),
        max(rv.mul(0.95), riv.mul(0.45).mul(smoothstep(0.62, 0.45, c))),
      ),
    );
    h.assign(float(0.3).add(float(0.045).add(rl).mul(float(1.0).sub(sea))));
  });
  const liv = float(1.0)
    .sub(sea)
    .mul(float(1.0).sub(riv))
    .mul(smoothstep(0.5, 0.75, c));
  pop.assign(liv.mul(float(0.05).add(clus)));
  city.assign(liv.mul(clus).mul(pts.mul(1.2).add(road.mul(0.4))));
}

/** 2 冰 */
export function iceLand(
  S: Skin,
  { q, w, al, ck, p, wat, h, wr, st, rv, vl, ao, rl, lat, pop, clus, city, pts, road }: Nodes,
) {
  const { uAAA } = S;
  const mt = rdg(q.mul(2.4).add(w.mul(2.0)), int(7));
  const f = fbm(q.mul(2.0).add(w.mul(2.0)), int(7));
  al.assign(mix(vec3(0.18, 0.36, 0.47), vec3(0.72, 0.82, 0.86), smoothstep(0.36, 0.62, f)));
  al.assign(mix(al, vec3(0.33, 0.22, 0.2), smoothstep(0.72, 0.92, rdg(q.mul(1.7).add(w.mul(2.6)), int(5))).mul(0.55)));
  // T1 冰封星 AAA：歐羅巴式深藍冰隙裂紋（Lineae）＋冰川壓脊
  const lineae = float(1.0).sub(smoothstep(0.0, 0.055, ck));
  al.assign(
    mix(
      al,
      vec3(0.05, 0.2, 0.29),
      float(1.0)
        .sub(smoothstep(0.0, 0.09, ck))
        .mul(0.6),
    ),
  );
  al.assign(mix(al, vec3(0.04, 0.18, 0.34), lineae.mul(uAAA).mul(0.65)));
  al.mulAssign(float(0.5).add(fbm(p.mul(36.0), int(4)).mul(0.24)));
  wat.assign(
    float(1.0)
      .sub(smoothstep(0.38, 0.44, f))
      .mul(0.8),
  );
  h.assign(
    float(0.3)
      .add(f.mul(0.35))
      .add(mt.mul(0.25))
      .sub(
        float(1.0)
          .sub(smoothstep(0.0, 0.1, ck))
          .mul(0.09),
      ),
  );
  If(wr, () => {
    const ln = float(1.0).sub(wat.div(0.8));
    al.assign(
      mix(al, vec3(0.17, 0.17, 0.19).mul(float(0.6).add(fbm(p.mul(36.0), int(4)).mul(0.8))), st.mul(0.7).mul(ln)),
    );
    al.assign(
      mix(
        al,
        vec3(0.3, 0.52, 0.62).mul(float(0.8).add(fbm(p.mul(70.0), int(3)).mul(0.4))),
        max(rv, vl.mul(0.45)).mul(ln),
      ),
    );
    al.mulAssign(ao);
    h.assign(
      float(0.3)
        .add(f.mul(0.12))
        .add(rl)
        .sub(
          float(1.0)
            .sub(smoothstep(0.0, 0.1, ck))
            .mul(0.05),
        ),
    );
  });
  const liv = smoothstep(0.75, 0.35, lat).mul(smoothstep(0.42, 0.55, f));
  pop.assign(liv.mul(float(0.05).add(clus)));
  city.assign(liv.mul(clus).mul(pts.mul(1.3).add(road.mul(0.45))));
}

/** 3 荒岩 */
export function rockLand(S: Skin, { q, w, p, al, h, wr, vl, ao, st, rl, pop, clus, city, pts }: Nodes) {
  const { pits, uAAA, uSeed } = S;
  const f = fbm(q.mul(1.7).add(w.mul(2.0)), int(7)).toVar();
  const m = smoothstep(0.5, 0.62, fbm(q.mul(0.9).add(11.0), int(4)));
  const k = pits(p);
  // T1 荒岩星：於 AAA 模式亦啟用月球／水星式撞擊坑輻射紋（Ejecta Rays）與深峽谷層次
  If(uAAA.greaterThan(0.5).or(float(GFX.real ? 1.0 : 0.0).greaterThan(0.5)), () => {
    Loop(4, ({ i }: any) => {
      const fi = float(i);
      const a = normalize(h33(uSeed.add(fi.mul(7.3)).add(2.0)).sub(0.5));
      const X = normalize(cross(a, vec3(0.3, 1.0, 0.2)));
      const r = acos(clamp(dot(p, a), -1.0, 1.0));
      const th = atan(dot(p, cross(X, a)), dot(p, X));
      const ry = pow(max(vn(vec3(cos(th).mul(9.0), sin(th).mul(9.0), fi.mul(5.0))), 0.0), 3.0).mul(2.2);
      f.addAssign(
        ry
          .mul(exp(r.negate().mul(3.6)))
          .mul(smoothstep(0.035, 0.06, r))
          .mul(0.42)
          .mul(float(1.0).sub(m.mul(0.4))),
      );
    });
  });
  al.assign(mix(vec3(0.21, 0.175, 0.15), vec3(0.07, 0.065, 0.068), m).mul(float(0.55).add(f.mul(0.8))));
  al.mulAssign(float(1.0).add(clamp(k.mul(2.2), -0.55, 0.8)));
  al.assign(mix(al, vec3(0.34, 0.29, 0.24), smoothstep(0.62, 0.85, rdg(q.mul(2.0).add(w), int(6))).mul(0.4)));
  al.mulAssign(float(0.72).add(fbm(p.mul(50.0), int(4)).mul(0.45)));
  h.assign(clamp(float(0.42).add(f.mul(0.2)).add(k.mul(0.75)), 0.0, 1.0));
  If(wr, () => {
    al.assign(mix(al, vec3(0.3, 0.235, 0.175).mul(float(0.6).add(f.mul(0.8))), vl.mul(0.45)));
    al.mulAssign(ao.mul(mix(1.0, 0.82, st)));
    h.assign(clamp(float(0.36).add(rl).add(k.mul(0.75)), 0.0, 1.0));
  });
  const liv = float(1.0)
    .sub(m.mul(0.6))
    .mul(smoothstep(0.55, 0.7, fbm(q.mul(2.0).add(3.0), int(4))));
  pop.assign(liv.mul(float(0.02).add(clus)));
  city.assign(liv.mul(clus).mul(pts).mul(0.5));
}

/** 6 結晶 */
export function crystalLand(S: Skin, { w, p, q, ck, al, h, wat, clus, pop, city, pts }: Nodes) {
  const { cell } = S;
  const j = w.mul(0.55);
  const a = cell(p.mul(4.6).add(j));
  const b = cell(p.mul(12.0).add(j.mul(2.0)));
  const e = cell(p.mul(31.0).add(j.mul(3.0)));
  const fld = smoothstep(0.4, 0.58, fbm(q.mul(1.8).add(7.0), int(5)).add(a.v.x.mul(0.1)).sub(0.05));
  const t1 = dot(a.dl, a.v.xyz.sub(0.5));
  const t2 = dot(b.dl, b.v.xyz.sub(0.5));
  const t3 = dot(e.dl, e.v.xyz.sub(0.5));
  const rvC = float(1.0)
    .sub(smoothstep(0.0, 0.085, ck.add(fbm(p.mul(9.0), int(4)).sub(0.5).mul(0.05))))
    .mul(smoothstep(0.53, 0.6, fbm(q.mul(1.5).add(21.0), int(4))));
  const fc = clamp(float(0.5).add(t1.mul(1.1)).add(t2.mul(0.9)).add(t3.mul(0.6)), 0.0, 1.0);
  const ro = mix(vec3(0.018, 0.02, 0.034), vec3(0.085, 0.08, 0.115), fbm(p.mul(13.0).add(w.mul(2.0)), int(6)));
  const cr = mix(vec3(0.012, 0.055, 0.13), vec3(0.26, 0.5, 0.66), fc.mul(fc).mul(fc)).toVar();
  cr.assign(
    mix(
      cr,
      mix(vec3(0.055, 0.018, 0.15), vec3(0.44, 0.26, 0.66), fc.mul(fc)),
      smoothstep(0.5, 0.66, fbm(q.mul(1.2).sub(4.0), int(3)).add(a.v.z.mul(0.14)).sub(0.07)),
    ),
  );
  cr.mulAssign(
    float(0.4)
      .add(b.v.y)
      .mul(float(0.7).add(e.v.y.mul(0.6))),
  );
  cr.addAssign(
    vec3(0.3, 0.42, 0.5).mul(
      smoothstep(0.04, 0.0, a.v.w)
        .mul(0.26)
        .add(smoothstep(0.05, 0.0, b.v.w).mul(0.22))
        .add(smoothstep(0.05, 0.0, e.v.w).mul(0.08)),
    ),
  );
  al.assign(mix(ro, cr, fld));
  al.assign(mix(al, vec3(0.006, 0.012, 0.022), rvC.mul(0.92)));
  h.assign(
    clamp(
      float(0.36)
        .add(fbm(q.mul(2.0), int(5)).mul(0.12))
        .add(fld.mul(a.v.y.mul(0.1).add(t1.mul(0.42)).add(t2.mul(0.17)).add(t3.mul(0.06))))
        .sub(rvC.mul(0.16)),
      0.0,
      1.0,
    ),
  );
  wat.assign(0.0);
  const liv = rvC.mul(smoothstep(0.35, 0.6, clus.add(0.35)));
  pop.assign(liv.mul(0.9).add(0.02));
  city.assign(liv.mul(float(0.35).add(pts)));
}

/** 8 隕擊 */
export function craterLand(S: Skin, { q, w, p, al, h, wat, clus, pop, city, pts, road }: Nodes) {
  const { crat } = S;
  const f = fbm(q.mul(1.6).add(w.mul(2.2)), int(7));
  const k = crat(p, 1.7, 0.75)
    .mul(1.5)
    .add(crat(p, 4.1, 0.6).mul(0.8))
    .add(crat(p, 10.0, 0.6).mul(0.36))
    .add(crat(p, 25.0, 0.65).mul(0.16));
  const m = smoothstep(0.44, 0.6, fbm(q.mul(1.1).add(w).add(13.0), int(5)));
  const sc = rdg(q.mul(1.5).add(w.mul(1.8)).add(4.0), int(6));
  const gr = fbm(vec3(p.x.mul(9.0), p.y.mul(46.0), p.z.mul(9.0)).add(w.mul(7.0)), int(5));
  al.assign(mix(vec3(0.036, 0.038, 0.043), vec3(0.185, 0.21, 0.245), m.mul(float(0.35).add(f.mul(0.9)))));
  al.mulAssign(float(0.7).add(gr.mul(0.55)));
  al.assign(
    mix(
      al,
      vec3(0.105, 0.052, 0.03).mul(float(0.6).add(f.mul(0.8))),
      smoothstep(0.52, 0.7, fbm(q.mul(2.3).sub(8.0), int(6)))
        .mul(float(1.0).sub(m))
        .mul(0.75),
    ),
  );
  const ol = smoothstep(0.5, 0.66, fbm(p.mul(19.0).add(w.mul(3.0)), int(5))).mul(
    smoothstep(0.52, 0.64, fbm(q.mul(1.4).add(31.0), int(4))),
  );
  al.assign(mix(al, vec3(0.085, 0.076, 0.044).mul(float(0.4).add(fbm(p.mul(90.0), int(3)).mul(1.1))), ol.mul(0.6)));
  al.mulAssign(float(1.0).add(clamp(k.mul(1.9), -0.62, 0.75)));
  al.assign(mix(al, vec3(0.34, 0.35, 0.37), smoothstep(0.7, 0.92, sc).mul(0.4).mul(m)));
  al.mulAssign(float(0.76).add(fbm(p.mul(70.0), int(4)).mul(0.4)));
  h.assign(
    clamp(
      float(0.42)
        .add(f.sub(0.5).mul(0.16))
        .add(k.mul(0.62))
        .add(smoothstep(0.55, 0.62, sc).mul(0.055)),
      0.0,
      1.0,
    ),
  );
  wat.assign(0.0);
  const liv = smoothstep(-0.02, -0.09, k).mul(float(0.4).add(clus.mul(0.6)));
  pop.assign(liv.mul(0.8).add(clus.mul(0.015)));
  city.assign(liv.mul(clus).mul(pts.add(road.mul(0.35))));
}

/** 9 濃霧下的沙丘與湖 */
export function hazeLand({ q, w, p, lat, al, wat, h, pop, clus, city, pts, road }: Nodes) {
  const el = fbm(q.mul(1.5).add(w.mul(1.6)), int(8));
  const mt = rdg(q.mul(2.2).add(w), int(6));
  const n4 = fbm(p.mul(48.0), int(4));
  const be = smoothstep(0.46, 0.28, lat.add(fbm(p.mul(3.0), int(4)).sub(0.5).mul(0.34))).mul(
    smoothstep(0.56, 0.47, el),
  );
  const du = float(0.5).add(
    sin(
      p.y
        .add(fbm(p.mul(5.0).add(w), int(4)).sub(0.5).mul(0.1))
        .mul(230.0)
        .add(w.x.mul(14.0)),
    ).mul(0.5),
  );
  const lk = smoothstep(0.5, 0.66, lat.add(fbm(p.mul(2.4).add(7.0), int(4)).sub(0.5).mul(0.5))).mul(
    smoothstep(0.47, 0.462, el),
  );
  const rvM = smoothstep(0.93, 0.985, rdg(q.mul(2.1).add(w.mul(2.6)).add(17.0), int(5)))
    .mul(smoothstep(0.42, 0.6, lat))
    .mul(float(1.0).sub(lk));
  al.assign(
    mix(vec3(0.145, 0.09, 0.05), vec3(0.33, 0.255, 0.175), smoothstep(0.44, 0.66, el.add(mt.sub(0.5).mul(0.1)))),
  );
  al.assign(mix(al, vec3(0.052, 0.03, 0.016).mul(float(0.55).add(du.mul(0.95))), be.mul(0.88)));
  al.mulAssign(float(0.66).add(n4.mul(0.62)));
  al.assign(
    mix(
      al,
      vec3(0.44, 0.38, 0.3),
      smoothstep(0.7, 0.9, mt)
        .mul(smoothstep(0.52, 0.64, el))
        .mul(0.5),
    ),
  );
  al.assign(mix(al, vec3(0.095, 0.052, 0.024), smoothstep(0.485, 0.468, el).mul(float(1.0).sub(be)).mul(0.5)));
  wat.assign(max(lk, rvM.mul(0.8)));
  al.assign(mix(al, vec3(0.004, 0.006, 0.008), wat));
  h.assign(
    mix(
      float(0.3)
        .add(max(el.sub(0.465), 0.0))
        .add(mt.mul(0.1).mul(smoothstep(0.5, 0.62, el)))
        .add(be.mul(du).mul(0.012)),
      0.295,
      lk,
    ).sub(rvM.mul(0.02)),
  );
  const liv = float(1.0)
    .sub(lk)
    .mul(float(1.0).sub(be.mul(0.8)))
    .mul(smoothstep(0.62, 0.5, abs(el.sub(0.52)).mul(4.0)));
  pop.assign(liv.mul(float(0.04).add(clus)));
  city.assign(liv.mul(clus).mul(pts.mul(1.2).add(road.mul(0.45))));
}

/** 10 多孔 */
export function spongeLand(S: Skin, { w, p, q, al, h, wat, pop, clus, city, pts, road }: Nodes) {
  const { cell } = S;
  const j = w.mul(0.5);
  const a = cell(p.mul(4.2).add(j));
  const b = cell(p.mul(9.5).add(j.mul(1.6)));
  const e = cell(p.mul(22.0).add(j.mul(3.0)));
  const n4 = fbm(p.mul(40.0), int(4));
  const f = fbm(q.mul(1.7).add(w.mul(2.0)), int(6));
  const r1 = length(a.dl).div(float(0.3).add(a.v.x.mul(0.26)));
  const r2 = length(b.dl).div(float(0.24).add(b.v.x.mul(0.3)));
  const r3 = length(e.dl).div(float(0.2).add(e.v.x.mul(0.32)));
  const z = n4.sub(0.5).mul(0.34);
  const o1 = step(0.22, a.v.y).mul(smoothstep(0.0, 0.16, a.v.w));
  const o2 = step(0.18, b.v.y).mul(smoothstep(0.0, 0.16, b.v.w));
  const o3 = step(0.25, e.v.y).mul(smoothstep(0.0, 0.2, e.v.w));
  const p1 = smoothstep(1.06, 0.62, r1.add(z)).mul(o1);
  const p2 = smoothstep(1.06, 0.6, r2.add(z)).mul(o2);
  const p3 = smoothstep(1.05, 0.55, r3.add(z)).mul(o3);
  const rm1 = exp(square(r1.add(z).sub(1.1).mul(6.0)).negate()).mul(o1);
  const rm2 = exp(square(r2.add(z).sub(1.1).mul(5.0)).negate())
    .mul(o2)
    .mul(0.8);
  const rm3 = exp(square(r3.add(z).sub(1.1).mul(4.0)).negate())
    .mul(o3)
    .mul(0.4);
  const rm = max(max(rm1, rm2), rm3);
  const dp = clamp(
    p1
      .mul(0.62)
      .add(p2.mul(float(0.5).sub(p1.mul(0.12))))
      .add(p3.mul(0.24)),
    0.0,
    1.0,
  );
  al.assign(mix(vec3(0.15, 0.138, 0.126), vec3(0.3, 0.275, 0.245), f).mul(float(0.62).add(n4.mul(0.72))));
  al.assign(mix(al, vec3(0.42, 0.395, 0.36), clamp(rm, 0.0, 1.0).mul(0.55).mul(float(1.0).sub(dp))));
  const fl = smoothstep(0.28, 0.6, dp);
  al.assign(mix(al, al.mul(vec3(0.36, 0.3, 0.27)), smoothstep(0.06, 0.4, dp)));
  al.assign(mix(al, vec3(0.02, 0.014, 0.011).mul(n4.add(0.6)), fl.mul(0.92)));
  h.assign(clamp(float(0.52).add(f.sub(0.5).mul(0.12)).add(rm.mul(0.035)).sub(dp.mul(0.42)), 0.0, 1.0));
  wat.assign(0.0);
  pop.assign(fl.mul(float(0.35).add(clus)).add(0.01));
  city.assign(fl.mul(float(0.16).add(clus)).mul(pts.mul(1.1).add(0.1).add(road.mul(0.25))));
}
