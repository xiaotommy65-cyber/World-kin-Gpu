/* ───────────── 座艙裡用：畫座艙之前，先把接觸陰影、霧與光柱併進世界 ─────────────
   這三樣都是照「世界」的深度算的。等座艙畫完才合成的話，霧會蓋在手臂上、世界的接觸陰影會不見（座艙會清掉深度）。 */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';

const { Fn, float, vec2, vec3, vec4, max, mix, select } = TSL as any;

/** 輸出＝要加上的光，透明度＝世界要留下幾成；直接疊在多重取樣的主畫面上。公式與 pipeline.ts 的合成相同 */
export function createMergeMat(U: Record<string, any>) {
  const tAO = refTex2D(U.tAO);
  const tVol = refTex2D(U.tVol);
  const tRays = refTex2D(U.tRays);
  const tE = refTex2D(U.tE);
  const uOn = refU(U.uOn, 'vec3'); // 接觸陰影、霧、光柱各自開不開
  const uExpo = refU(U.uExpo, 'float');
  const uDim = refU(U.uDim, 'float');
  const uAd = refU(U.uAd, 'float');
  const uPx = refU(U.uPx, 'vec2');
  const frag = Fn(() => {
    const u = passUV();
    const ao = tAO.sample(u).level(0.0);
    const m = tE.sample(vec2(0.5, 0.5)).level(0.0).r;
    const meter = select(m.greaterThan(0.1).and(m.lessThan(4.0)), m, float(1.0));
    const guard = float(1.0).div(max(uExpo.mul(uDim).mul(mix(1.0, meter, uAd)), float(1.0)));
    const a = vec2(uPx.x.mul(1.8), uPx.y.mul(-0.9));
    const b = vec2(uPx.x.mul(-0.9), uPx.y.mul(-1.8));
    const rays = vec3(0.0).toVar();
    for (const o of [a, a.negate(), b, b.negate()]) rays.addAssign(tRays.sample(u.add(o)).level(0.0).rgb);
    const add = tVol
      .sample(u)
      .level(0.0)
      .rgb.mul(uOn.y)
      .add(rays.mul(0.25 * 0.68).mul(uOn.z));
    return vec4(add.mul(guard), mix(float(1.0), ao.r, ao.b.mul(uOn.x)));
  });
  return makePassMat(frag(), U, {
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.SrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
}
