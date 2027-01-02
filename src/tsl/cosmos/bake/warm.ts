/* ───────────── 有海或有生命的星球：類地、海洋、眼球星 ───────────── */
import * as TSL from 'three/tsl';
import { fbm, rdg } from '../../lib/noise';
import type { Nodes, Skin } from './kit';

const {
  If,
  float,
  int,
  vec2,
  vec3,
  abs,
  pow,
  exp,
  sin,
  cos,
  acos,
  atan,
  length,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
} = TSL as any;

/** 0 類地：陸地、沙漠、森林、極冠 */
export function terraLand(
  S: Skin,
  { c, q, w, lat, p, ck, wr, vl, st, rl, ao, al, h, rv, er4, wat, clus, pop, city, pts, road }: Nodes,
) {
  const { uAAA, uSeed, uPass, uRiv, banks } = S;
  const land = smoothstep(0.498, 0.508, c);
  const e = max(c.sub(0.5), 0.0).mul(4.0);
  const mt = rdg(q.mul(2.6).add(w), int(7));
  const mo = fbm(q.mul(2.3).add(30.0), int(5));
  const dry = smoothstep(0.47, 0.6, mo.add(0.12).sub(abs(lat.sub(0.38)).mul(0.8)));
  const ice = smoothstep(0.79, 0.83, lat.add(fbm(p.mul(6.0), int(5)).sub(0.5).mul(0.22))).toVar();
  const sea = mix(
    vec3(0.004, 0.022, 0.055),
    vec3(0.012, 0.125, 0.15),
    pow(max(smoothstep(0.36, 0.5, c), 0.0), 3.0),
  ).toVar();
  const g = mix(vec3(0.028, 0.075, 0.03), vec3(0.11, 0.125, 0.04), fbm(p.mul(22.0), int(4))).toVar();
  const desN = fbm(p.mul(16.0), int(4));
  const desCol = vec3(0.4, 0.25, 0.12)
    .mul(float(0.75).add(desN.mul(0.5)))
    .toVar();
  const foldRidge = float(0.0).toVar();

  // T1 WebGPU AAA 專屬 4K 衛星地質強化（包覆於 If(uAAA > 0.5) 內：WebGL2 與 ?legacy=1 零額外算力消耗！）
  If(uAAA.greaterThan(0.5), () => {
    // 極地碎裂浮冰帶（複用 ck 零額外雜訊）
    const iceEdge = smoothstep(0.73, 0.81, lat.add(mo.sub(0.5).mul(0.18)));
    const floes = smoothstep(0.035, 0.12, ck).mul(iceEdge).mul(float(1.0).sub(land));
    ice.assign(max(ice, floes.mul(0.86)));
    // 巴哈馬式藍綠珊瑚礁淺海大陸棚＋深海海溝
    const shelfNoise = fbm(p.mul(28.0).add(uSeed), int(3));
    const shelf = pow(max(smoothstep(0.38, 0.5, c), 0.0), 2.5);
    const reefShoal = smoothstep(0.455, 0.5, c.add(shelfNoise.sub(0.5).mul(0.048))).mul(
      float(0.55).add(shelfNoise.mul(0.85)),
    );
    sea.assign(
      mix(
        mix(vec3(0.002, 0.014, 0.046), vec3(0.008, 0.068, 0.138), shelf),
        vec3(0.022, 0.25, 0.28),
        clamp(reefShoal.mul(0.85), 0.0, 0.94),
      ),
    );
    // 板塊褶皺山脈鏈（複用 mt 搭配單次 4-octave 褶皺調製，超快且極具喜馬拉雅脊線感）
    const beltMask = smoothstep(0.44, 0.72, mo.mul(0.6).add(rdg(q.mul(1.8).add(w), int(4)).mul(0.55)));
    foldRidge.assign(pow(mt, 1.55).mul(beltMask));
    // 深邃衛星雨林與撒哈拉鹽鹼沙漠色階
    g.assign(mix(vec3(0.015, 0.056, 0.02), vec3(0.125, 0.135, 0.045), smoothstep(0.28, 0.74, desN)));
    const desRich = mix(vec3(0.45, 0.27, 0.125), vec3(0.6, 0.5, 0.36), smoothstep(0.58, 0.86, desN));
    desCol.assign(desRich.mul(float(0.76).add(shelfNoise.mul(0.46))));
  });

  const l = mix(g, desCol, dry).toVar();
  l.assign(mix(l, vec3(0.16, 0.125, 0.1), smoothstep(0.32, 0.68, mt.mul(e).mul(1.7).add(foldRidge.mul(0.55)))));
  l.assign(
    mix(
      l,
      vec3(0.82, 0.87, 0.92),
      smoothstep(0.72, 0.93, mt.mul(e.add(0.5)).add(foldRidge.mul(0.12)).add(lat.mul(0.35))),
    ),
  );
  l.mulAssign(float(0.72).add(fbm(p.mul(50.0), int(4)).mul(0.5)));
  If(wr, () => {
    const n4 = fbm(p.mul(50.0), int(4));
    l.assign(mix(g, desCol, dry));
    l.assign(mix(l, g.mul(1.18).add(vec3(0.0, 0.015, 0.0)), vl.mul(float(0.35).add(dry.mul(0.5)))));
    l.assign(
      mix(
        l,
        vec3(0.16, 0.13, 0.105).mul(float(0.68).add(n4.mul(0.62))),
        clamp(st.mul(0.85).add(foldRidge.mul(0.45)), 0.0, 1.0),
      ),
    );
    l.assign(mix(l, vec3(0.145, 0.12, 0.1), smoothstep(0.1, 0.28, rl).mul(0.68)));
    l.assign(
      mix(
        l,
        vec3(0.82, 0.87, 0.92),
        smoothstep(0.19, 0.29, rl.add(foldRidge.mul(0.08)).add(lat.mul(0.12)).add(n4.sub(0.5).mul(0.12))).mul(
          float(1.0).sub(st.mul(0.42)),
        ),
      ),
    );
    l.mulAssign(float(0.72).add(n4.mul(0.5)).mul(ao));
  });
  al.assign(mix(sea, l, land));
  If(uAAA.greaterThan(0.5), () => {
    // 有機破碎的自然海岸沙灘（避免均勻卡通橘框，僅在部分溫暖淺岸自然露出沙洲）
    const beachBreak = smoothstep(0.32, 0.72, desN);
    const beachLine = smoothstep(0.496, 0.505, c)
      .mul(smoothstep(0.517, 0.507, c))
      .mul(float(1.0).sub(ice))
      .mul(beachBreak);
    al.assign(mix(al, vec3(0.42, 0.39, 0.31), beachLine.mul(0.28)));
  });
  al.assign(mix(al, vec3(0.76, 0.85, 0.9).mul(float(0.85).add(fbm(p.mul(30.0), int(3)).mul(0.2))), ice));
  h.assign(mix(0.3, float(0.36).add(e.mul(0.5)).add(mt.mul(e).mul(0.55)).add(foldRidge.mul(0.14)), land));
  If(wr, () => {
    h.assign(mix(0.3, float(0.345).add(rl).add(foldRidge.mul(0.065)), land));
    const rivCol = mix(vec3(0.012, 0.075, 0.095), vec3(0.025, 0.14, 0.165), uAAA);
    al.assign(mix(al, rivCol, rv.mul(land).mul(float(1.0).sub(ice))));
    If(uAAA.greaterThan(0.5), () => {
      const plume = smoothstep(0.08, 0.22, er4.g)
        .mul(float(1.0).sub(land))
        .mul(smoothstep(0.44, 0.5, c))
        .mul(float(1.0).sub(ice));
      al.assign(mix(al, vec3(0.14, 0.26, 0.22), plume.mul(0.65)));
    });
  });
  h.assign(
    mix(
      h,
      float(0.42)
        .add(fbm(p.mul(20.0), int(4)).mul(0.05))
        .add(select(wr, rl.mul(0.5), float(0.0))),
      ice,
    ),
  );
  wat.assign(
    float(1.0)
      .sub(land.mul(float(1.0).sub(rv)))
      .mul(float(1.0).sub(ice)),
  );
  const liv = land
    .mul(float(1.0).sub(ice))
    .mul(float(1.0).sub(dry.mul(0.75)))
    .mul(exp(e.negate().mul(1.1)))
    .toVar();
  if (uPass === 1 || uPass === 3) {
    If(uRiv.greaterThan(0.0).and(wr), () => {
      const bk = banks(p, er4, st);
      const rich = smoothstep(0.0, 0.3, bk.x);
      liv.assign(
        land.mul(float(1.0).sub(ice)).mul(
          mix(
            float(1.0)
              .sub(dry.mul(0.75))
              .mul(exp(e.negate().mul(1.1))),
            1.0,
            rich,
          ),
        ),
      );
      clus.assign(clus.mul(0.24).add(bk.x));
      pop.assign(liv.mul(float(0.02).add(clus)));
      city.assign(
        liv.mul(
          clus
            .mul(pts.mul(0.9).add(road.mul(0.1)))
            .add(bk.x.mul(float(0.15).add(bk.x.mul(0.36))))
            .add(bk.y.mul(bk.y).mul(0.16))
            .add(pts.mul(0.03)),
        ),
      );
    }).Else(() => {
      pop.assign(liv.mul(float(0.05).add(clus)));
      city.assign(liv.mul(clus.mul(pts.add(road.mul(0.5))).add(pts.mul(0.1))));
    });
  } else {
    pop.assign(liv.mul(float(0.05).add(clus)));
    city.assign(liv.mul(clus.mul(pts.add(road.mul(0.5))).add(pts.mul(0.1))));
  }
}

/** 5 海洋：淺灘、群島、平台 */
export function oceanLand(
  S: Skin,
  { q, w, p, al, ck, lat, wr, st, rl, ao, er4, h, wat, clus, pop, city, pts, road }: Nodes,
) {
  const { uSeed, uAAA, cell } = S;
  const ch = smoothstep(0.56, 0.8, rdg(q.mul(1.2).add(w.mul(2.0)), int(4))).mul(
    smoothstep(0.4, 0.6, fbm(q.mul(0.9).add(5.0), int(3))),
  );
  const pk = fbm(p.mul(11.0).add(w.mul(3.0)).add(uSeed), int(7))
    .mul(0.86)
    .add(ch.mul(0.2))
    .sub(0.045);
  const land = smoothstep(0.605, 0.625, pk);
  const sh = smoothstep(0.47, 0.605, pk);
  const cu = fbm(vec3(p.x.mul(3.0), p.y.mul(7.0), p.z.mul(3.0)).add(w.mul(5.0)).add(uSeed), int(7));
  al.assign(mix(vec3(0.0015, 0.013, 0.05), vec3(0.004, 0.05, 0.105), smoothstep(0.3, 0.72, cu)));
  al.assign(mix(al, vec3(0.006, 0.13, 0.17), sh.mul(sh).mul(0.8)));
  al.assign(
    mix(al, vec3(0.05, 0.42, 0.4), smoothstep(0.62, 0.97, sh).mul(float(0.6).add(fbm(p.mul(40.0), int(3)).mul(0.5)))),
  );
  // T1 海洋星 AAA 重塑（《星際效應》寫實電影定調）：深邃藍寶石遠洋＋低調自然洋流深度層次＋真實淺海藍綠礁盤（絕不螢光假青）
  If(uAAA.greaterThan(0.5), () => {
    const trench = float(1.0)
      .sub(smoothstep(0.0, 0.085, ck))
      .mul(float(1.0).sub(sh));
    const gyre = smoothstep(0.44, 0.78, cu).mul(smoothstep(0.58, 0.88, fbm(p.mul(16.0).add(w.mul(4.0)), int(3))));
    al.assign(mix(al, vec3(0.001, 0.006, 0.024), trench.mul(0.72)));
    al.assign(mix(al, vec3(0.006, 0.052, 0.088), gyre.mul(float(1.0).sub(sh)).mul(0.5)));
    const reefNoise = fbm(p.mul(32.0).add(uSeed), int(3));
    const wideShelf = smoothstep(0.42, 0.565, pk.add(reefNoise.sub(0.5).mul(0.04)));
    const atollRing = smoothstep(0.535, 0.582, pk)
      .mul(smoothstep(0.618, 0.585, pk))
      .mul(float(0.55).add(reefNoise.mul(0.65)));
    al.assign(mix(al, vec3(0.01, 0.115, 0.165), wideShelf.mul(0.6)));
    al.assign(mix(al, vec3(0.032, 0.28, 0.31), clamp(atollRing.mul(0.88), 0.0, 0.8)));
  });
  const g = mix(vec3(0.05, 0.1, 0.035), vec3(0.2, 0.15, 0.1), smoothstep(0.63, 0.74, pk));
  al.assign(
    mix(
      al,
      mix(vec3(0.62, 0.54, 0.38), g, smoothstep(0.612, 0.632, pk)).mul(
        float(0.7).add(fbm(p.mul(60.0), int(3)).mul(0.5)),
      ),
      land,
    ),
  );
  const il = lat.add(fbm(p.mul(5.0), int(5)).sub(0.5).mul(0.3));
  const lead = smoothstep(0.02, 0.1, ck);
  const ice = smoothstep(0.74, 0.8, il).mul(mix(lead, 1.0, smoothstep(0.84, 0.95, il)));
  al.assign(mix(al, vec3(0.7, 0.82, 0.88).mul(float(0.72).add(fbm(p.mul(26.0), int(4)).mul(0.4))), ice));
  If(wr, () => {
    al.assign(
      mix(
        al,
        mix(vec3(0.045, 0.095, 0.032), vec3(0.13, 0.115, 0.095), max(st.mul(0.8), smoothstep(0.12, 0.34, rl)))
          .mul(float(0.7).add(fbm(p.mul(60.0), int(3)).mul(0.5)))
          .mul(ao),
        land.mul(smoothstep(0.0, 0.015, er4.a)).mul(0.9),
      ),
    );
  });
  h.assign(
    float(0.3)
      .add(cu.mul(0.012))
      .add(select(wr, land.mul(rl.add(0.03)), max(pk.sub(0.6), 0.0).mul(1.6))),
  );
  h.assign(mix(h, float(0.37).add(fbm(p.mul(20.0), int(3)).mul(0.04)), ice));
  wat.assign(float(1.0).sub(land).mul(float(1.0).sub(ice)));
  const pf = cell(p.mul(34.0));
  const rf = step(0.8, pf.v.x)
    .mul(smoothstep(0.4, 0.55, clus.add(sh.mul(0.5))))
    .mul(float(1.0).sub(ice))
    .mul(smoothstep(0.3, 0.24, length(pf.dl)));
  al.assign(mix(al, vec3(0.3, 0.31, 0.3).mul(float(0.6).add(pf.v.y.mul(0.8))), rf.mul(0.75)));
  wat.mulAssign(float(1.0).sub(rf));
  h.addAssign(rf.mul(0.05));
  const liv = max(rf, land.mul(0.9).mul(float(1.0).sub(ice))).add(sh.mul(0.12).mul(float(1.0).sub(ice)));
  pop.assign(
    liv.mul(0.9).add(
      float(1.0)
        .sub(ice)
        .mul(float(0.03).add(clus.mul(0.12))),
    ),
  );
  city.assign(
    rf
      .mul(float(0.75).add(pts.mul(0.3)))
      .add(land.mul(clus.mul(pts.add(road.mul(0.4))).add(pts.mul(0.25))).mul(float(1.0).sub(ice))),
  );
}

/** 11 眼球星：一面永晝、一面永夜，中間一圈宜居 */
export function eyeLand(S: Skin, { p, w, q, ck, al, h, wat, pop, clus, city, pts, road }: Nodes) {
  const { uSeed } = S;
  const wb = fbm(p.mul(2.6).add(uSeed), int(5))
    .sub(0.5)
    .mul(0.4)
    .add(fbm(p.mul(11.0).add(w), int(5)).sub(0.5).mul(0.1));
  const A = acos(clamp(p.x, -1.0, 1.0)).add(wb);
  const th = atan(p.z, p.y);
  const n4 = fbm(p.mul(46.0), int(4));
  const el = fbm(q.mul(1.7).add(w.mul(1.4)), int(7));
  const mt = rdg(q.mul(2.5).add(w), int(7));
  const ra = vec2(cos(th), sin(th));
  const ry = rdg(vec3(ra.mul(float(5.0).add(w.x.mul(2.0))), A.mul(1.3).add(uSeed.x)).add(w.mul(1.1)), int(6));
  const rf = rdg(vec3(ra.mul(15.0), A.mul(2.6).add(uSeed.y)).add(w.mul(2.6)), int(5));
  const cn = smoothstep(0.66, 0.9, ry)
    .mul(smoothstep(0.34, 0.62, A))
    .mul(smoothstep(1.32, 1.05, A));
  const cf = smoothstep(0.68, 0.92, rf)
    .mul(smoothstep(0.45, 0.75, A))
    .mul(smoothstep(1.32, 1.1, A));
  const sd = mix(vec3(0.205, 0.112, 0.068), vec3(0.27, 0.205, 0.14), smoothstep(0.62, 1.12, A)).toVar();
  sd.assign(
    mix(
      sd,
      vec3(0.105, 0.048, 0.032),
      smoothstep(0.38, 0.62, fbm(q.mul(2.3).add(9.0), int(6))).mul(smoothstep(1.2, 0.6, A)),
    ),
  );
  sd.mulAssign(float(0.62).add(n4.mul(0.72)));
  sd.assign(mix(sd, sd.mul(vec3(0.24, 0.2, 0.19)), max(cn, cf.mul(0.75))));
  const gl = mix(vec3(0.016, 0.013, 0.013), vec3(0.085, 0.048, 0.034), smoothstep(0.45, 0.7, el))
    .mul(float(0.6).add(n4.mul(0.8)))
    .toVar();
  gl.assign(mix(gl, vec3(0.085, 0.035, 0.02), smoothstep(0.04, 0.0, ck).mul(0.45)));
  al.assign(mix(gl, sd, smoothstep(0.33, 0.56, A.add(mt.sub(0.5).mul(0.16)))));
  const rg = smoothstep(1.06, 1.2, A).mul(smoothstep(1.62, 1.5, A));
  const se = rg.mul(smoothstep(0.505, 0.492, el.add(n4.sub(0.5).mul(0.012))));
  const g = mix(vec3(0.03, 0.07, 0.026), vec3(0.125, 0.125, 0.045), fbm(p.mul(21.0), int(4)))
    .mul(float(0.65).add(n4.mul(0.7)))
    .toVar();
  g.assign(mix(g, vec3(0.17, 0.135, 0.105), smoothstep(0.55, 0.85, mt).mul(smoothstep(0.52, 0.62, el))));
  al.assign(mix(al, g, rg.mul(float(1.0).sub(smoothstep(1.24, 1.08, A).mul(0.25)))));
  al.assign(mix(al, mix(vec3(0.01, 0.085, 0.105), vec3(0.005, 0.03, 0.06), smoothstep(0.49, 0.44, el)), se));
  const mr = max(cn, cf.mul(0.7)).mul(smoothstep(0.98, 1.14, A));
  al.assign(mix(al, vec3(0.012, 0.075, 0.085), mr.mul(0.7)));
  const ic = smoothstep(1.5, 1.6, A.add(mt.sub(0.5).mul(0.18)));
  const cr = float(1.0)
    .sub(smoothstep(0.0, 0.075, ck))
    .mul(ic);
  al.assign(
    mix(
      al,
      mix(vec3(0.5, 0.63, 0.7), vec3(0.8, 0.87, 0.91), smoothstep(0.4, 0.62, el)).mul(float(0.74).add(n4.mul(0.36))),
      ic,
    ),
  );
  al.assign(mix(al, vec3(0.1, 0.27, 0.36), cr.mul(0.75)));
  h.assign(
    float(0.33)
      .add(el.sub(0.47).mul(0.34).mul(float(1.0).sub(ic)))
      .add(mt.mul(0.1).mul(float(1.0).sub(se)).mul(float(1.0).sub(ic)))
      .sub(max(cn.mul(0.1), cf.mul(0.04)))
      .add(ic.mul(float(0.13).add(el.mul(0.05))))
      .sub(cr.mul(0.05)),
  );
  h.assign(mix(h, 0.315, se).sub(smoothstep(0.55, 0.15, A).mul(0.05)));
  wat.assign(max(se, mr.mul(0.7)).mul(float(1.0).sub(ic)));
  const liv = rg
    .mul(float(1.0).sub(se))
    .mul(float(1.0).sub(ic))
    .mul(smoothstep(0.8, 0.55, mt));
  pop.assign(liv.mul(float(0.12).add(clus)));
  city.assign(liv.mul(clus.mul(pts.mul(1.3).add(road.mul(0.6))).add(pts.mul(0.12))));
}
