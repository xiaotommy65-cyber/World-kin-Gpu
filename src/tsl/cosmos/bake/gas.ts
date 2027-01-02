/* ───────────── 4 氣態星：雲帶與風暴 ───────────── */
import * as TSL from 'three/tsl';
import { square } from '../../helpers';
import { fbm, h33 } from '../../lib/noise';
import type { Nodes, Skin } from './kit';

const { If, Loop, float, int, vec3, exp, sin, cos, length, normalize, mix, step, smoothstep } = TSL as any;

/** 雲帶、噴流與大風暴 */
export function gasLand(S: Skin, { p, w, al, lat, h, pop, clus, city, pts }: Nodes) {
  const { uSeed, uAAA } = S;
  // 氣態巨行星（uType === 4 或其他）：T1 AAA 升級朱諾號木星級高頻緯向噴流捲動與極地渦旋色帶
  const t = p.y.add(
    fbm(vec3(p.x, p.y.mul(3.0), p.z).mul(2.2).add(uSeed), int(5))
      .sub(0.5)
      .mul(0.15),
  );
  const b1 = fbm(vec3(t.mul(7.0), uSeed.x, 1.0), int(4));
  const b2 = fbm(vec3(t.mul(24.0), uSeed.y, 2.0), int(3));
  const sw = fbm(vec3(p.x.mul(3.0), t.mul(26.0), p.z.mul(3.0)).add(w.mul(3.0)).add(uSeed), int(6));
  const pa = vec3(0.5).add(cos(vec3(0.0, 0.1, 0.22).add(uSeed.z.mul(0.17)).mul(6.2832)).mul(0.5));
  al.assign(mix(vec3(0.27, 0.14, 0.07), vec3(0.62, 0.49, 0.35), smoothstep(0.32, 0.68, b1)));
  al.assign(mix(al, vec3(0.74, 0.67, 0.56), smoothstep(0.5, 0.72, b2).mul(0.6)));
  If(uAAA.greaterThan(0.5), () => {
    // 朱諾號木星級有機剪切渦旋（改用柔和剪切 fbm，杜絕高頻水平條紋掃描線）
    const tJet = t.add(sw.sub(0.5).mul(0.085));
    const jetEddy = fbm(vec3(p.x.mul(7.5), tJet.mul(18.0), p.z.mul(7.5)).add(w.mul(3.6)).add(uSeed), int(4));
    al.mulAssign(float(0.84).add(jetEddy.mul(0.34)));
    al.assign(mix(al, vec3(0.14, 0.22, 0.34).mul(float(0.6).add(sw.mul(0.7))), smoothstep(0.74, 0.94, lat).mul(0.55)));
  });
  al.mulAssign(mix(vec3(1.0), pa.mul(1.2).add(0.3), 0.55));
  al.mulAssign(float(0.62).add(sw.mul(0.75)));
  Loop(5, ({ i }: any) => {
    const k = h33(uSeed.add(float(i).mul(5.1)));
    const a0 = k.sub(0.5);
    const a = normalize(vec3(a0.x, a0.y.mul(0.7), a0.z));
    const d = p.sub(a);
    const r = length(vec3(d.x, d.y.mul(2.1), d.z)).div(float(0.05).add(k.z.mul(k.z).mul(0.13)));
    al.assign(
      mix(
        al,
        mix(vec3(0.66, 0.31, 0.17), vec3(0.8, 0.74, 0.64), step(0.6, k.x)).mul(
          float(0.7).add(sin(r.mul(14.0).add(sw.mul(9.0))).mul(0.45)),
        ),
        smoothstep(1.0, 0.55, r).mul(0.75),
      ),
    );
    al.mulAssign(float(1.0).sub(exp(square(r.sub(1.05).mul(6.0)).negate()).mul(0.3)));
  });
  h.assign(0.3);
  pop.assign(float(0.02).add(clus.mul(smoothstep(0.45, 0.6, b1))));
  city.assign(pop.mul(pts).mul(0.35));
}
