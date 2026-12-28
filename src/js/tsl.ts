/* ───────────── TSL 共用基礎與後製節點 ───────────── */
import * as TSL from 'three/tsl';
import { GFX } from './core';

export { TSL };

const {
  Fn,
  vec2,
  vec3,
  vec4,
  float,
  mat3,
  max,
  min,
  clamp,
  mix,
  dot,
  log2,
  pow,
  smoothstep,
  fract,
  sin,
  screenCoordinate,
  uv,
} = TSL;

/**
 * 原版 Worldkiln AgX 色調曲線（對應 post-final.frag 的 agx()）
 * 輸出已含螢幕 gamma（配合 renderPipeline.outputColorTransform = false）。
 */
export const agxWorldkiln = Fn(([cIn]: any) => {
  const c = cIn.toVar();
  const agxExp = float(GFX.real ? 1.5 : 1.6);
  const agxCon = float(GFX.real ? 1.62 : 1.5);
  const agxSat = float(GFX.real ? 1.22 : 1.35);
  const agxRed = float(0.1);

  const redPush = agxRed
    .mul(max(c.r.sub(max(c.g, c.b)), 0.0))
    .mul(smoothstep(0.2, 1.6, c.r));
  const c1 = vec3(c.r, c.g.add(redPush), c.b).mul(agxExp);

  // Column-major mat3 matching GLSL mat3(...)
  const mIn = mat3(
    0.842479, 0.0423282, 0.0423757,
    0.0784336, 0.8784686, 0.0784336,
    0.0792237, 0.0791661, 0.879143,
  );
  const c2 = clamp(log2(max(mIn.mul(c1), 1e-10)).add(12.47393).div(16.5), 0.0, 1.0).toVar();
  const a = c2.mul(c2);
  const b = a.mul(a);
  const poly = b
    .mul(a)
    .mul(15.5)
    .sub(b.mul(c2).mul(40.14))
    .add(b.mul(31.96))
    .sub(a.mul(c2).mul(6.868))
    .add(a.mul(0.4298))
    .add(c2.mul(0.1191))
    .sub(0.00232);
  const c3 = pow(max(poly, 0.0), vec3(agxCon));
  const luma = dot(c3, vec3(0.2126, 0.7152, 0.0722));
  const c4 = mix(vec3(luma), c3, agxSat);

  const mOut = mat3(
    1.196879, -0.0528969, -0.0529716,
    -0.0980209, 1.151903, -0.0980435,
    -0.0990297, -0.0989612, 1.151074,
  );
  return clamp(mOut.mul(c4), 0.0, 1.0);
});

/**
 * 原版 BloomNode 高通濾波器（對應原版 render.ts post.down 的 th=0.95 軟膝與 14.0 上限）
 */
export const worldkilnBloomHighPass = Fn(({ input, threshold }: any) => {
  const c = max(input.rgb, vec3(0.0)).toVar();
  const l = max(c.r, max(c.g, c.b));
  const w = smoothstep(threshold.mul(0.55), threshold.mul(1.6), l);
  return vec4(min(c.mul(w), vec3(14.0)), 1.0);
});

/** 基礎 M1 後製合成節點（AgX + Bloom + 調色 + 閃光 + 暗角 + 抖動；M4 將擴充完整動態模糊/景深/次元斬/自動曝光） */
export function buildBasePostNode(
  sceneColorNode: any,
  bloomNode: any,
  u: Record<string, any>,
) {
  return Fn(() => {
    const pUv = uv();
    const v = pUv.sub(0.5);
    const A = vec2(u.uAsp, 1.0);
    const c = max(sceneColorNode.rgb, vec3(0.0)).toVar();
    c.addAssign(bloomNode.rgb.mul(u.uBloom));
    c.mulAssign(u.uExpo.mul(u.uDim));
    const q = dot(v.mul(A), v.mul(A));
    c.mulAssign(vec3(1.0).add(u.uFlash.mul(1.15)));
    c.addAssign(
      u.uFlash.mul(
        float(0.1)
          .add(float(0.95).mul(TSL.exp(q.mul(-9.0))))
          .add(float(3.0).mul(max(max(u.uFlash.r, u.uFlash.g).sub(0.55), 0.0))),
      ),
    );
    const mapped: any = (agxWorldkiln as any)(c).mul(float(1.0).sub(dot(v, v).mul(0.27))).toVar();
    const graded: any = clamp(mapped.sub(0.42).mul(u.uGrade.x).add(0.42), 0.0, 1.0);
    const luma: any = dot(graded, vec3(0.3, 0.59, 0.11));
    const sat: any = clamp(mix(vec3(luma, luma, luma), graded, u.uGrade.y), 0.0, 1.0);
    const dither = fract(sin(dot(screenCoordinate.xy.add(u.uTime), vec2(12.9898, 78.233))).mul(43758.5453))
      .sub(0.5)
      .div(160.0);
    return vec4(clamp(sat.add(dither), 0.0, 1.0) as any, 1.0);
  })();
}
