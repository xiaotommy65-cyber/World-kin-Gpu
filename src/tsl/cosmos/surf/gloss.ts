/* ───────────── 地面的反光：岩石、冰、冰透光與結晶星的虹彩 ───────────── */
import * as TSL from 'three/tsl';
import { film } from '../../lib/ramp';
import type { Nodes, Skin } from './bind';

const { If, float, vec3, sqrt, pow, exp, dot, normalize, min, max, mix, smoothstep } = TSL as any;

/** 岩石微光、冰面反光、冰透光、虹彩 */
export function glossOn(S: Skin, { pbrBlend, sd, V, N, landRough, c, sunc, nd, sh, d, fz, al, n1, p, skyl }: Nodes) {
  const { ctx, uAAA } = S;
  // D2 實拍掃描 PBR 陸地微高光（粗糙度驅動：乾岩砂地完全啞光、濕岸碎石與冰面呈現自然物理微反光）
  If(pbrBlend.greaterThan(0.01).and(sd.greaterThan(-0.04)), () => {
    const HLand = normalize(ctx.uSun.add(V));
    const nhL = max(dot(N, HLand), 0.0);
    const aL = max(landRough.mul(landRough), float(0.04));
    const a2L = aL.mul(aL);
    const dL = nhL.mul(nhL).mul(a2L.sub(1.0)).add(1.0);
    const specL = a2L.div(max(dL.mul(dL).mul(3.14159), float(1e-4))).mul(0.04);
    c.addAssign(
      sunc
        .mul(min(specL, float(0.55)))
        .mul(nd)
        .mul(sh)
        .mul(pbrBlend),
    );
  });

  const H = normalize(ctx.uSun.add(V));
  c.addAssign(
    max(ctx.uIce.mul(float(1.0).sub(d.r)), fz.mul(1.6))
      .mul(pow(max(dot(N, H), 0.0), 30.0))
      .mul(0.25)
      .mul(sunc)
      .mul(nd),
  );
  c.addAssign(fz.mul(vec3(0.012, 0.03, 0.045)));

  // 冰透光
  If(ctx.uThru.greaterThan(0.0), () => {
    const k = mix(dot(N, ctx.uSun), sd, 0.4);
    const q = min(k, 0.0);
    const w = float(0.458)
      .mul(k.add(sqrt(k.mul(k).add(0.0436))))
      .mul(exp(q.mul(q).negate().mul(2.25)));
    c.addAssign(
      al
        .mul(ctx.uThru)
        .mul(float(1.0).sub(d.r))
        .mul(mix(sunc, ctx.uSunC.mul(1.3), 0.6))
        .mul(vec3(0.57, 1.18, 1.82))
        .mul(max(w.sub(nd), 0.0))
        .mul(mix(0.5, 1.0, sh))
        .mul(mix(1.0, 1.55, uAAA)),
    );
  });

  // 結晶星薄膜虹彩
  If(ctx.uFilm.greaterThan(0.0).and(sd.greaterThan(-0.1)), () => {
    const nv = max(dot(N, V), 0.0);
    const nh0 = max(dot(N, H), 0.0);
    const nh2 = nh0.mul(nh0);
    const nh4 = nh2.mul(nh2);
    const nh8 = nh4.mul(nh4);
    const nh16 = nh8.mul(nh8);
    const q = float(1.0).sub(nv);
    const f = mix(
      film(float(470.0).add(n1.mul(30.0)), nv).mul(vec3(1.0, 0.8, 1.0)),
      mix(film(float(640.0), nv), vec3(1.0), 0.45),
      smoothstep(-0.02, 0.1, dot(N.sub(p), vec3(0.55, 0.62, -0.56))),
    );
    c.addAssign(
      ctx.uFilm
        .mul(float(1.0).sub(d.r))
        .mul(float(1.0).sub(fz))
        .mul(f)
        .mul(
          sunc
            .mul(nd)
            .mul(sh)
            .mul(nh16)
            .mul(mix(0.42, 0.85, uAAA))
            .add(
              skyl
                .mul(q)
                .mul(q)
                .mul(mix(0.9, 1.45, uAAA)),
            ),
        ),
    );
  });
}
