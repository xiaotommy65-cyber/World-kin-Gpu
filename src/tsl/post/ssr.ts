/* ───────────── D4：半解析深度螢幕空間反射（Half-Res Depth SSR） ─────────────
   在 post_overlay 階段（TAA 前）從深度緩衝重建視角座標與平滑法線，
   沿反射向量進行指數步進螢幕空間光線追蹤（16 步桌機 / 24 步極致），
   讓爆炸火光、長槍光束、行星切割環與星球倒映在光滑海面、金屬裝甲與座艙玻璃上。 */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';

const {
  Fn,
  If,
  Loop,
  Break,
  float,
  int,
  vec2,
  vec3,
  vec4,
  abs,
  pow,
  dot,
  cross,
  normalize,
  reflect,
  min,
  max,
  clamp,
  fract,
  smoothstep,
  select,
  texture,
  screenCoordinate,
} = TSL as any;

const linearizeDepth = (z: any, near: any, far: any) =>
  near.mul(far).div(max(far.sub(z.mul(far.sub(near))), 1e-5));

const viewPosFromUV = (rtUv: any, linZ: any, tanHalfX: any, tanHalfY: any) => {
  const ndcX = rtUv.x.mul(2.0).sub(1.0);
  const ndcY = float(1.0).sub(rtUv.y.mul(2.0));
  return vec3(ndcX.mul(tanHalfX).mul(linZ), ndcY.mul(tanHalfY).mul(linZ), linZ.negate());
};

const uvFromViewPos = (vp: any, tanHalfX: any, tanHalfY: any) => {
  const invZ = float(1.0).div(max(vp.z.negate(), 1e-4));
  const ndcX = vp.x.mul(invZ).div(tanHalfX);
  const ndcY = vp.y.mul(invZ).div(tanHalfY);
  return vec2(ndcX.mul(0.5).add(0.5), float(0.5).sub(ndcY.mul(0.5)));
};

export function createSSRMat(depthTexture: any, U: Record<string, any>) {
  const tDepth = texture(depthTexture);
  const tColor = refTex2D(U.tColor);
  const uPx = refU(U.uPx, 'vec2');
  const uProj = refU(U.uProj, 'vec4'); // (tanHalfX, tanHalfY, near, far)
  const uSteps = refU(U.uSteps, 'float');
  const uStrength = refU(U.uStrength, 'float');

  const sampleZ = (u: any) =>
    linearizeDepth(tDepth.sample(clamp(u, vec2(0.001), vec2(0.999))).level(0.0).r, uProj.z, uProj.w);

  const frag = Fn(() => {
    const uv = passUV();
    const rawD = tDepth.sample(uv).level(0.0).r;
    const out = vec4(0.0, 0.0, 0.0, 0.0).toVar();

    If(rawD.lessThan(0.9998), () => {
      const zC = linearizeDepth(rawD, uProj.z, uProj.w);
      // 僅對中近景（海面、機甲裝甲、座艙框、爆炸周邊）追蹤有效螢幕空間反射
      If(zC.lessThan(42.0), () => {
        const pC = viewPosFromUV(uv, zC, uProj.x, uProj.y);

        // 最小深度梯度重建平滑視角法線，避免輪廓黑邊
        const uL = uv.sub(vec2(uPx.x, 0.0));
        const uR = uv.add(vec2(uPx.x, 0.0));
        const uD = uv.add(vec2(0.0, uPx.y));
        const uU = uv.sub(vec2(0.0, uPx.y));
        const zL = sampleZ(uL);
        const zR = sampleZ(uR);
        const zD = sampleZ(uD);
        const zU = sampleZ(uU);
        const pX = select(
          abs(zR.sub(zC)).lessThan(abs(zL.sub(zC))),
          viewPosFromUV(uR, zR, uProj.x, uProj.y).sub(pC),
          pC.sub(viewPosFromUV(uL, zL, uProj.x, uProj.y)),
        );
        const pY = select(
          abs(zU.sub(zC)).lessThan(abs(zD.sub(zC))),
          viewPosFromUV(uU, zU, uProj.x, uProj.y).sub(pC),
          pC.sub(viewPosFromUV(uD, zD, uProj.x, uProj.y)),
        );
        const N = normalize(cross(pX, pY));
        const V = normalize(pC);
        const nv = max(dot(N.negate(), V), 0.0);
        const fres = pow(clamp(float(1.0).sub(nv), 0.0, 1.0), 2.8);

        If(fres.greaterThan(0.04), () => {
          const R = reflect(V, N);
          // 交錯梯度噪點打散步進分層，交由 TAA 進一步時間穩定
          const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
          const distBase = max(zC.mul(0.025), 0.015);
          const stepLen = distBase.toVar();
          const rayT = stepLen.mul(float(0.35).add(ign.mul(0.65))).toVar();
          const hit = float(0.0).toVar();
          const hitUv = vec2(0.0).toVar();

          const maxSteps = int(uSteps);
          Loop({ start: int(0), end: int(24), type: 'int', name: 'i' }, ({ i }: any) => {
            If(i.greaterThanEqual(maxSteps), () => {
              Break();
            });
            const pRay = pC.add(R.mul(rayT));
            If(pRay.z.greaterThanEqual(uProj.z.negate()), () => {
              Break();
            });
            const sUv = uvFromViewPos(pRay, uProj.x, uProj.y);
            If(
              sUv.x.lessThan(0.005).or(sUv.x.greaterThan(0.995)).or(sUv.y.lessThan(0.005)).or(sUv.y.greaterThan(0.995)),
              () => {
                Break();
              },
            );
            const rawS = tDepth.sample(sUv).level(0.0).r;
            const zS = linearizeDepth(rawS, uProj.z, uProj.w);
            const rayZ = pRay.z.negate();
            const diff = rayZ.sub(zS);
            const thick = max(stepLen.mul(1.85), zC.mul(0.018));
            If(rawS.lessThan(0.9998).and(diff.greaterThan(0.002)).and(diff.lessThan(thick)), () => {
              hit.assign(1.0);
              hitUv.assign(sUv);
              Break();
            });
            stepLen.mulAssign(1.22);
            rayT.addAssign(stepLen);
          });

          If(hit.greaterThan(0.5), () => {
            const ex = min(hitUv.x, float(1.0).sub(hitUv.x));
            const ey = min(hitUv.y, float(1.0).sub(hitUv.y));
            const edgeFade = smoothstep(0.0, 0.08, min(ex, ey));
            const distFade = smoothstep(42.0, 14.0, zC);
            const col = min(tColor.sample(hitUv).level(0.0).rgb, vec3(3.8));
            const lum = max(col.r, max(col.g, col.b));
            // 優先強化高能量亮光反射（火光/雷射/切割環/日光），暗部克制不髒畫面
            const energyW = smoothstep(0.08, 0.65, lum);
            const w = clamp(edgeFade.mul(distFade).mul(fres).mul(energyW).mul(uStrength), 0.0, 0.85);
            out.assign(vec4(col.mul(w), w));
          });
        });
      });
    });

    return out;
  });

  return makePassMat(frag(), U);
}
