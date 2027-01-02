/* ───────────── 7 都市星：街廓、幹道、港口與廠區 ───────────── */
import * as TSL from 'three/tsl';
import { HUBS } from '../../../js/glsl';
import { fbm, h31, rdg, vn } from '../../lib/noise';
import type { Nodes, Skin } from './kit';

const {
  If,
  Loop,
  float,
  int,
  vec2,
  vec3,
  floor,
  fract,
  abs,
  sin,
  cos,
  acos,
  atan,
  dot,
  cross,
  normalize,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
} = TSL as any;

/** 整顆都是城市 */
export function cityLand(kit: Skin, { p, w, c, q, al, wat, h, pop, city, turn }: Nodes) {
  const { uHub, cell, uSeed, lots, uCiv, uToneA, uToneB, uPass } = kit;
  const rr = float(9.0).toVar();
  const hs = float(1.0).toVar();
  const hy = float(0.0).toVar();
  const hc = vec3(0.0, 1.0, 0.0).toVar();
  Loop(HUBS, ({ i }: any) => {
    const k = uHub.element(i);
    If(k.w.greaterThan(0.0), () => {
      const r = acos(clamp(dot(p, k.xyz), -1.0, 1.0)).div(k.w);
      If(r.lessThan(rr), () => {
        rr.assign(r);
        hc.assign(k.xyz);
        hs.assign(k.w);
      });
      for (const jVal of [1, 3]) {
        const o = uHub.element(int(TSL.mod(float(i.add(jVal)), float(HUBS))));
        If(o.w.greaterThan(0.0), () => {
          const n = normalize(cross(k.xyz, o.xyz));
          If(
            dot(cross(k.xyz, p), n)
              .greaterThanEqual(0.0)
              .and(dot(cross(p, o.xyz), n).greaterThanEqual(0.0)),
            () => {
              const d = abs(
                dot(p, n).add(
                  fbm(p.mul(3.0).add(float(i).add(jVal)), int(3))
                    .sub(0.5)
                    .mul(0.1),
                ),
              );
              hy.assign(max(hy, smoothstep(0.0034, 0.001, d).mul(jVal === 1 ? 1.0 : 0.7)));
            },
          );
        });
      }
    });
  });
  const hw0 = smoothstep(1.5, 0.1, rr);
  const hw = mix(hw0, hw0.mul(hw0), 0.4);
  const n5 = fbm(p.mul(9.0).add(w), int(5));
  const D = cell(p.mul(4.6));
  const S = cell(p.mul(14.0));
  const cc = normalize(p.add(S.dl.div(14.0)));
  const X0 = normalize(cross(cc, vec3(0.31, 0.95, 0.07)));
  const Y0 = cross(X0, cc);
  const an = D.v.x.mul(1.5708).add(select(S.v.x.greaterThan(0.72), float(0.7854), float(0.0)));
  const X = X0.mul(cos(an))
    .add(Y0.mul(sin(an)))
    .toVar();
  const Y = cross(X, cc).toVar();
  const u = vec2(dot(p.sub(cc), X), dot(p.sub(cc), Y)).toVar();
  const sd = floor(S.v.z.mul(97.0)).toVar();
  const ar = smoothstep(0.022, 0.006, D.v.w).toVar();
  const sr = smoothstep(0.03, 0.01, S.v.w).toVar();
  const rg = float(0.0).toVar();
  const core = float(0.0).toVar();
  If(rr.lessThan(1.0), () => {
    const HX = normalize(cross(hc, vec3(0.3, 1.0, 0.2)));
    const HY = cross(HX, hc);
    const o = p.sub(hc);
    const v = vec2(dot(o, HX), dot(o, HY));
    const th = atan(v.y, v.x).div(6.2831853);
    const R = floor(rr.mul(4.0));
    const na = float(6.0).add(floor(h31(hc.mul(9.0).add(uSeed)).mul(5.0)));
    const m = R.add(1.0).mul(0.25).mul(hs).mul(6.2831853);
    core.assign(1.0);
    X.assign(normalize(HX.mul(v.x).add(HY.mul(v.y))));
    u.assign(vec2(rr.mul(hs), th.mul(m)));
    sd.assign(R.add(3.0));
    const sp = abs(fract(th.mul(na).add(fbm(p.mul(5.0), int(3)).sub(0.5).mul(0.5))).sub(0.5))
      .div(na)
      .mul(6.2831853)
      .mul(rr)
      .mul(hs);
    const ringRoad = smoothstep(
      0.0046,
      0.0014,
      abs(
        fract(
          rr
            .mul(4.0)
            .add(fbm(p.mul(6.0).add(3.0), int(3)).sub(0.5).mul(0.7))
            .add(0.5),
        ).sub(0.5),
      )
        .mul(0.25)
        .mul(hs),
    ).mul(smoothstep(0.35, 0.5, vn(p.mul(7.0).add(R.mul(5.0))).add(float(1.0).sub(rr).mul(0.25))));
    rg.assign(max(smoothstep(0.0046, 0.0014, sp).mul(smoothstep(0.04, 0.12, rr)), ringRoad));
    ar.assign(0.0);
    sr.assign(0.0);
  });
  const gLot = lots(u.mul(13.0), sd.add(63.0));
  const aLot = lots(u.mul(44.0), sd);
  const bLot = lots(u.mul(125.0), sd.add(31.0));
  const sv0 = c.add(hw.mul(0.075)).add(aLot.x.sub(0.5).mul(0.01)).add(bLot.x.sub(0.5).mul(0.005));
  const liftK = smoothstep(1.15, 0.35, rr.add(n5.sub(0.5).mul(0.9)));
  const sv = max(sv0, mix(sv0, uCiv.x.add(0.03), liftK));
  const land = smoothstep(uCiv.x.sub(0.0016), uCiv.x.add(0.0016), sv);
  const sh = smoothstep(uCiv.x.sub(0.09), uCiv.x, sv);
  const ind = smoothstep(0.54, 0.62, fbm(q.mul(1.9).add(4.0), int(5)).add(uCiv.z).add(aLot.z.sub(0.5).mul(0.05))).mul(
    float(1.0).sub(smoothstep(1.3, 0.7, rr)),
  );
  const gr = max(
    smoothstep(0.57, 0.63, fbm(q.mul(2.9).add(21.0), int(6)).add(uCiv.y).add(bLot.z.sub(0.5).mul(0.07)))
      .mul(float(1.0).sub(hw.mul(0.75)))
      .mul(float(1.0).sub(ind))
      .mul(step(0.12, bLot.y)),
    core.mul(step(0.9, gLot.z)).mul(step(0.15, bLot.y)),
  );
  const roadC = max(max(ar.mul(0.9), sr.mul(0.6)), rg);
  const st1 = smoothstep(0.06, 0.02, aLot.w);
  const st2 = smoothstep(0.14, 0.04, bLot.w);
  const tVal = clamp(
    float(0.4)
      .add(fbm(q.mul(2.1).sub(9.0), int(5)).sub(0.5).mul(1.1))
      .add(n5.sub(0.5).mul(0.6))
      .add(select(core.greaterThan(0.5), gLot.y.sub(0.5).mul(0.55).sub(0.1), S.v.y.sub(0.5).mul(0.22)))
      .add(aLot.y.sub(0.5).mul(0.24))
      .add(bLot.y.sub(0.5).mul(0.34))
      .add(hw.mul(0.12)),
    0.0,
    1.0,
  );
  al.assign(mix(uToneA, uToneB, tVal));
  al.assign(
    mix(
      al,
      uToneA.mul(mix(vec3(1.15, 0.8, 0.62), vec3(0.8), bLot.z)).mul(float(0.6).add(bLot.y.mul(0.9))),
      ind.mul(0.85),
    ),
  );
  al.assign(
    mix(
      al,
      mix(vec3(0.016, 0.036, 0.02), vec3(0.05, 0.066, 0.034), fbm(p.mul(40.0), int(4))).mul(
        float(0.75).add(bLot.y.mul(0.5)),
      ),
      gr.mul(0.9),
    ),
  );
  al.mulAssign(float(0.7).add(fbm(p.mul(70.0), int(4)).mul(0.62)));
  al.mulAssign(
    float(1.0)
      .add(step(0.94, bLot.z).mul(0.55).mul(float(1.0).sub(gr)))
      .sub(step(bLot.z, 0.12).mul(0.35)),
  );
  al.mulAssign(
    float(1.0)
      .sub(st2.mul(0.34))
      .mul(float(1.0).sub(st1.mul(0.3))),
  );
  al.assign(mix(al, uToneA.mul(0.55), roadC.mul(0.8)));
  const sea = mix(vec3(0.003, 0.01, 0.021), vec3(0.01, 0.036, 0.048), sh.mul(sh));
  al.assign(mix(sea.mul(float(0.8).add(n5.mul(0.4))), al, land));
  al.assign(mix(al, uToneB.mul(0.55), hy.mul(float(1.0).sub(land)).mul(0.9)));
  al.assign(mix(al, uToneA.mul(0.6), hy.mul(land).mul(0.7)));
  wat.assign(float(1.0).sub(land).mul(float(1.0).sub(hy)));
  h.assign(
    mix(
      0.3,
      float(0.345)
        .add(land.mul(bLot.y.mul(0.03).add(aLot.y.mul(0.03)).add(n5.sub(0.5).mul(0.1)).add(hw.mul(0.05))))
        .sub(st2.mul(0.01).add(st1.mul(0.018)).add(max(roadC, hy).mul(0.03)))
        .sub(gr.mul(0.02)),
      land,
    ),
  );
  pop.assign(
    land
      .mul(float(0.26).add(n5.mul(0.3)).add(hw.mul(0.6)))
      .mul(float(1.0).sub(gr.mul(0.75)))
      .mul(float(1.0).sub(ind.mul(0.35)))
      .mul(float(1.0).sub(max(roadC, hy).mul(0.6))),
  );
  const fab = smoothstep(0.36, 0.7, fbm(q.mul(2.6).add(13.0), int(6)).add(hw.mul(0.25)));
  const bx2 = bLot.x.mul(bLot.x);
  city.assign(
    land.mul(
      float(0.05)
        .add(fab.mul(fab).mul(0.34))
        .mul(float(0.25).add(bx2.mul(1.5)))
        .mul(float(1.0).sub(ind.mul(0.75)))
        .mul(float(1.0).sub(gr.mul(0.85)))
        .add(hw.mul(hw).mul(float(0.18).add(bx2.mul(0.34)).add(gLot.x.mul(0.1))))
        .add(ar.mul(0.45).add(sr.mul(0.3)).mul(fab).mul(fab))
        .add(
          smoothstep(0.8, 0.97, rdg(p.mul(7.0).add(w.mul(2.5)).add(uSeed), int(4))).mul(float(0.1).add(fab.mul(0.45))),
        )
        .add(st1.mul(0.16).mul(fab))
        .add(rg.mul(float(0.55).add(hw.mul(0.4)))),
    ),
  );
  city.assign(max(city, hy.mul(float(0.55).add(n5.mul(0.35)))));
  if (uPass === 3) {
    const E = normalize(vec3(p.z, 1e-5, p.x.negate()));
    const N = cross(p, E);
    turn.assign(fract(atan(dot(X, N).negate(), dot(X, E)).div(1.5707963).add(1.0)));
  }
}
