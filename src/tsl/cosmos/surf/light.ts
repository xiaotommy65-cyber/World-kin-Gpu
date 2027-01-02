/* ───────────── 陽光：雲影、山影、環影、日照與天光的顏色 ───────────── */
import * as TSL from 'three/tsl';
import { SLIM } from '../../../js/aaa';
import { GFX } from '../../../js/core';
import { AIR_H } from '../air';
import type { Nodes, Skin } from './bind';

const {
  If,
  Loop,
  float,
  int,
  vec2,
  vec3,
  abs,
  pow,
  log2,
  dot,
  length,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  select,
  BRDF_EON,
} = TSL as any;

/** 照得到太陽的程度：雲影、山影、環的影子 */
export function shadeOf(S: Skin, { pit, cloudShadowTex, gone, gas, sd, E, No, a, s, uvBase, p }: Nodes) {
  const { REAL, ctx, uAAA, vnG } = S;
  const sh = (
    REAL
      ? pit.mul(float(1.0).sub(smoothstep(0.05, 0.75, cloudShadowTex).mul(0.86).mul(ctx.uCloud).mul(gone)))
      : float(1.0)
          .sub(
            cloudShadowTex
              .mul(mix(0.72, 0.88, uAAA))
              .mul(ctx.uCloud)
              .mul(gone),
          )
          .mul(pit)
  ).toVar();

  // 山影（AAA 在各畫質下皆啟用 7 步高精度山脈水平面自陰影，雕塑日照山脊長影）
  const shadeSteps = SLIM ? int(REAL ? 7 : 4) : select(uAAA.greaterThan(0.5), int(7), int(REAL ? 7 : 4)).toVar();
  If(
    gas
      .lessThan(0.5)
      .and(sd.greaterThan(-0.04))
      .and(sd.lessThan(mix(0.55, 0.68, uAAA))),
    () => {
      const o0 = vec2(dot(ctx.uSun, E), dot(ctx.uSun, No));
      const l = max(length(o0), 0.02);
      const sl = max(sd, 0.0).div(l);
      const z = a.a.mul(0.05);
      const o = o0.mul(vec2(float(0.15915494).div(s), 0.31830989)).div(l);
      const shad = float(0.0).toVar();
      const mapScale = GFX.map / 6.2832;
      Loop({ start: int(1), end: shadeSteps, type: 'int', name: 'i' }, ({ i }: any) => {
        const fi2 = float(i.mul(i));
        const xLegacy = REAL ? float(0.0034).add(fi2.mul(0.0011)) : float(0.004).add(fi2.mul(0.0026));
        const xAAA = float(0.003).add(fi2.mul(0.00115));
        const x = SLIM ? xLegacy : mix(xLegacy, xAAA, uAAA);
        const lod = log2(x.mul(mapScale)).sub(1.1);
        shad.assign(
          max(
            shad,
            ctx.tA
              .sample(uvBase.add(o.mul(x)))
              .level(lod)
              .a.mul(0.05)
              .sub(z)
              .sub(sl.mul(x))
              .sub(0.0004)
              .div(float(0.0022).add(x.mul(0.09))),
          ),
        );
      });
      sh.mulAssign(
        float(1.0).sub(
          clamp(shad, 0.0, 1.0)
            .mul(smoothstep(mix(0.55, 0.68, uAAA), 0.38, sd))
            .mul(mix(0.9, 0.96, uAAA)),
        ),
      );
    },
  );

  // 行星環影子
  If(ctx.uRing.greaterThan(0.0).and(ctx.uSun.y.mul(p.y).lessThan(0.0)), () => {
    const rr = length(p.sub(ctx.uSun.mul(p.y.div(ctx.uSun.y))).xz);
    const x = rr.sub(1.34).div(0.91);
    sh.mulAssign(
      float(1.0).sub(
        ctx.uRing
          .mul(0.78)
          .mul(smoothstep(0.0, 0.06, x))
          .mul(smoothstep(1.0, 0.86, x))
          .mul(smoothstep(0.0, 0.03, abs(x.sub(0.56)).sub(0.022)))
          .mul(float(0.55).add(vnG(vec3(rr.mul(26.0), 1.0, 2.0)).mul(0.45))),
      ),
    );
  });
  return sh;
}

/** 太陽與天空的顏色，靠近晨昏線偏暖 */
export function sunOf(S: Skin, { sd, airTex, nr }: Nodes) {
  const { REAL, ctx, uLook } = S;
  const suncLegacy = REAL
    ? vec3(1.62, 1.52, 1.42)
        .mul(ctx.uSunC)
        .mul(select(ctx.uAir.greaterThan(0.1), ctx.sunT(float(1.0), sd), vec3(1.0)))
    : mix(vec3(1.5, 0.55, 0.2), vec3(1.55, 1.45, 1.32), smoothstep(-0.02, 0.35, sd)).mul(ctx.uSunC);
  // AAA 寫實衛星攝影光影：嚴格控制亮部不爆白（避免 AgX 去飽和發粉），加深暗面與晨昏線琥珀紅橘散射
  const termWarm = mix(vec3(1.55, 0.58, 0.22), vec3(1.0), smoothstep(-0.03, 0.24, sd));
  const suncAAA = vec3(1.48, 1.42, 1.34)
    .mul(ctx.uSunC)
    .mul(select(ctx.uAir.greaterThan(0.1), ctx.sunT(float(1.0), sd).mul(termWarm), termWarm));
  const sunc = mix(suncLegacy, suncAAA, uLook);
  const skyl = airTex.rgb
    .mul(ctx.airB())
    .mul(AIR_H * 3.2)
    .mul(ctx.uSunC)
    .mul(mix(1.0, 0.62, uLook));
  const ambLegacy = REAL ? float(0.35) : float(1.0).add(nr.mul(1.6));
  const amb = mix(ambLegacy, float(0.14), uLook);
  return { sunc, amb, skyl };
}

/** 受光後的地面顏色 */
export function litGround(
  S: Skin,
  { al, water, gas, landRough, pbrBlend, fz, N, V, nd, sunc, sh, nr, sd, open, amb, skyl, p, d }: Nodes,
) {
  const { uLook, ctx, uAAA, uPit } = S;
  // AAA 深邃衛星反照率：深鈷藍海洋＋翡翠珊瑚淺礁＋濃郁翠綠/赭石陸地，保留淺海藍綠通透感
  const alRich = pow(max(al, vec3(0.0)), vec3(1.22)).mul(0.88);
  const alEff = mix(
    al,
    mix(alRich, alRich.mul(vec3(0.52, 0.84, 1.06)), water.mul(0.72)),
    uLook.mul(float(1.0).sub(ctx.uLava)).mul(float(1.0).sub(gas)),
  );

  // Phase 2E #1：Three.js r188 BRDF_EON 能量守恆粗糙漫反射（夾上限並依 nd 柔合，防掠射輪廓 s/max(NL,NV) 奇異值爆亮）
  const eonRough = mix(mix(float(0.88), landRough, pbrBlend), float(0.32), clamp(ctx.uIce.add(fz), 0.0, 1.0));
  const eonRaw = BRDF_EON({
    lightDirection: ctx.uSun,
    diffuseColor: clamp(alEff, vec3(0.0), vec3(1.0)),
    roughness: eonRough,
    normalView: N,
    viewDirection: V,
  }).mul(3.14159265);
  const eonSafe = min(eonRaw, alEff.mul(1.28));
  const eonW = uAAA
    .mul(float(1.0).sub(water))
    .mul(float(1.0).sub(gas))
    .mul(smoothstep(0.02, 0.22, nd));
  const alSun = mix(alEff, eonSafe, eonW);

  const c = alSun
    .mul(
      sunc.mul(
        nd
          .mul(sh)
          .mul(mix(1.9, 1.78, uLook))
          .add(
            nr
              .mul(0.07)
              .mul(smoothstep(-0.05, 0.6, sd))
              .mul(open),
          ),
      ),
    )
    .add(
      alEff.mul(
        vec3(0.013, 0.017, 0.026)
          .mul(amb)
          .mul(open)
          .add(skyl.mul(float(0.62).add(dot(N, p).mul(0.38))).mul(open)),
      ),
    )
    .mul(float(1.0).sub(uPit.mul(mix(0.3, 0.46, uAAA)).mul(smoothstep(0.1, 0.9, d.g))))
    .toVar();
  return c;
}
