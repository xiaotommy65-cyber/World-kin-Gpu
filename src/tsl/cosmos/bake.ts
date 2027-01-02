/* ───────────── 4K 行星地表烘焙：顏色與高度、城市與水、雲圖、傷痕雜訊 ─────────────
   每型每張各編一支（render.ts 的 bakeMat）。各型星球在 bake/ 底下：warm 有海的、rock 岩石與冰、city 都市、gas 氣態、clouds 雲圖。 */
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { makePassMat, passUV } from '../helpers';
import { fbm, fbr, h31, rdg, vn } from '../lib/noise';
import { bakeKit, crackle, dirOf } from './bake/kit';
import { cityLand } from './bake/city';
import { cloudPass } from './bake/clouds';
import { gasLand } from './bake/gas';
import { craterLand, crystalLand, hazeLand, iceLand, lavaLand, rockLand, spongeLand } from './bake/rock';
import { eyeLand, oceanLand, terraLand } from './bake/warm';

const { Fn, If, float, int, vec3, vec4, abs, sqrt, pow, length, min, max, clamp, smoothstep, screenCoordinate } =
  TSL as any;

/** 依照 (surfaceType, passIndex) 建立獨立編譯的 4K 行星烘焙 TSL 材質 */
export function createBakeMat(uType: number, uPass: number, bakeU: Record<string, any>) {
  const S = bakeKit(uType, uPass, bakeU);
  const { uSeed, uTint, uVar, uWear, reliefCalc } = S;

  // ── PASS 2：雲層（依 uType 編譯專屬分支，保持與原版相同輕量編譯） ──
  if (uPass === 2) {
    const frag = Fn(() => cloudPass(S))();
    return makePassMat(frag, bakeU, { defines: { BAKE: 1, uType, uPass } });
  }

  // ── PASS 0 / 1 / 3：地表反照率＋高度（0）、城市／水域／人口／裂紋（1）、傷痕雜訊／人口／街道轉角（3） ──
  const frag = Fn(() => {
    const p = dirOf(passUV());
    const q = p.mul(1.55).add(uSeed);
    const lat = abs(p.y);
    const w = vec3(fbm(q.mul(1.3), int(4)), fbm(q.mul(1.3).add(7.7), int(4)), fbm(q.mul(1.3).sub(5.1), int(4))).sub(
      0.5,
    );
    const c = fbm(q.add(w.mul(1.5)), int(8)).add(uType === 0 ? uVar.mul(0.05) : 0.0);
    const ck = crackle(p.add(uSeed));

    const al = vec3(0.0).toVar();
    const h = float(0.3).toVar();
    const wat = float(0.0).toVar();
    const pop = float(0.0).toVar();
    const city = float(0.0).toVar();
    const turn = float(1.0).toVar();

    const clus = smoothstep(0.5, 0.68, fbr(p.mul(5.5).add(uSeed.mul(2.0)), int(4))).toVar();
    const pts = pow(max(vn(p.mul(170.0)), 0.0), 5.0)
      .mul(2.4)
      .add(pow(max(vn(p.mul(90.0).add(5.0)), 0.0), 7.0).mul(2.0));
    const road = smoothstep(0.72, 0.95, rdg(p.mul(13.0).add(w.mul(2.0)), int(3)));

    const er4 = vec4(0.0).toVar();
    const eg = vec3(0.0).toVar();
    const rl = float(0.0).toVar();
    const st = float(0.0).toVar();
    const rv = float(0.0).toVar();
    const vl = float(0.0).toVar();
    const ao = float(1.0).toVar();
    const wr = uWear.greaterThan(0.0);
    if (uType === 0 || uType === 1 || uType === 2 || uType === 3 || uType === 5) {
      If(wr, () => {
        const res = reliefCalc(p);
        rl.assign(res.h);
        er4.assign(res.e);
        eg.assign(res.g);
        st.assign(smoothstep(1.4, 4.2, length(eg)));
        rv.assign(smoothstep(0.195, 0.24, er4.g).mul(smoothstep(0.0, 0.004, er4.a)));
        vl.assign(smoothstep(0.08, 0.17, er4.g));
        ao.assign(float(1.0).add(clamp(er4.b.mul(4.0), -0.34, 0.24)));
      });
    }

    if (uType === 0) {
      terraLand(S, { c, q, w, lat, p, ck, wr, vl, st, rl, ao, al, h, rv, er4, wat, clus, pop, city, pts, road });
    } else if (uType === 1) {
      lavaLand(S, { q, w, c, ck, al, p, wat, h, wr, st, ao, rv, rl, pop, clus, city, pts, road });
    } else if (uType === 2) {
      iceLand(S, { q, w, al, ck, p, wat, h, wr, st, rv, vl, ao, rl, lat, pop, clus, city, pts, road });
    } else if (uType === 3) {
      rockLand(S, { q, w, p, al, h, wr, vl, ao, st, rl, pop, clus, city, pts });
    } else if (uType === 5) {
      oceanLand(S, { q, w, p, al, ck, lat, wr, st, rl, ao, er4, h, wat, clus, pop, city, pts, road });
    } else if (uType === 6) {
      crystalLand(S, { w, p, q, ck, al, h, wat, clus, pop, city, pts });
    } else if (uType === 7) {
      cityLand(S, { p, w, c, q, al, wat, h, pop, city, turn });
    } else if (uType === 8) {
      craterLand(S, { q, w, p, al, h, wat, clus, pop, city, pts, road });
    } else if (uType === 9) {
      hazeLand({ q, w, p, lat, al, wat, h, pop, clus, city, pts, road });
    } else if (uType === 10) {
      spongeLand(S, { w, p, q, al, h, wat, pop, clus, city, pts, road });
    } else if (uType === 11) {
      eyeLand(S, { p, w, q, ck, al, h, wat, pop, clus, city, pts, road });
    } else {
      gasLand(S, { p, w, al, lat, h, pop, clus, city, pts });
    }

    if (uPass === 0) {
      const dith = h31(vec3(screenCoordinate.xy, 7.0))
        .sub(0.5)
        .div(GFX.real ? 4096.0 : 255.0);
      return vec4(sqrt(clamp(al.mul(uTint), 0.0, 1.0)), clamp(h.add(dith), 0.0, 1.0));
    }
    if (uPass === 1) {
      return vec4(min(city, 1.0), wat, min(pop, 1.0), ck);
    }
    return vec4(
      clamp(fbm(p.mul(15.0), int(4)).sub(0.5).mul(1.7).add(0.5), 0.0, 1.0),
      rdg(p.mul(18.0), int(3)),
      min(pop, 1.0),
      turn,
    );
  })();

  return makePassMat(frag, bakeU, { defines: { BAKE: 1, uType, uPass } });
}
