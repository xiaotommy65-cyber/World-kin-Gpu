/* ───────────── 半解析深度 GTAO（Horizon-Based Ground-Truth Ambient Occlusion）＋雙邊保邊濾波（A2） ───────────── */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';

const {
  Fn,
  If,
  float,
  vec2,
  vec3,
  vec4,
  abs,
  sin,
  cos,
  floor,
  dot,
  cross,
  length,
  normalize,
  max,
  clamp,
  mix,
  fract,
  smoothstep,
  select,
  texture,
  screenCoordinate,
} = TSL as any;

/** 深度轉線性視角距離（相容 WebGPU [0,1] 與 WebGL2 [0,1] 透視深度） */
const linearizeDepth = (z: any, near: any, far: any) =>
  near.mul(far).div(max(far.sub(z.mul(far.sub(near))), 1e-5));

/** 由頂起貼圖 UV 與線性深度還原視角空間座標（+X 右、+Y 上、-Z 前） */
const viewPosFromUV = (rtUv: any, linZ: any, tanHalfX: any, tanHalfY: any) => {
  const ndcX = rtUv.x.mul(2.0).sub(1.0);
  const ndcY = float(1.0).sub(rtUv.y.mul(2.0));
  return vec3(ndcX.mul(tanHalfX).mul(linZ), ndcY.mul(tanHalfY).mul(linZ), linZ.negate());
};

/** 1. 半解析 Horizon-Based GTAO Pass（輸出 R=AO 係數, G=正規化線性深度供雙邊模糊用） */
export function createGTAOMat(depthTexture: any, U: Record<string, any>) {
  // DepthTexture 必須直接綁定 texture(depthTexture)，讓 WGSL 正確產生 texture_depth_2d
  const tDepth = texture(depthTexture);
  const uPx = refU(U.uPx, 'vec2'); // 全解析 1/w, 1/h
  const uProj = refU(U.uProj, 'vec4'); // (tanHalfFov*aspect, tanHalfFov, near, far)
  const uStrength = refU(U.uStrength, 'float');

  const sampleZ = (u: any) => linearizeDepth(tDepth.sample(clamp(u, vec2(0.001), vec2(0.999))).level(0.0).r, uProj.z, uProj.w);

  // 深度圖是一格一個值，取樣點要先對到格子中央，還原的座標才和讀到的深度同一點；差半格，貼地平視時整片地面會誤判成自己擋自己，長出橫條紋
  const snap = (u: any) => floor(u.div(uPx)).add(0.5).mul(uPx);

  const frag = Fn(() => {
    const uv = snap(passUV()).toVar();
    const rawD = tDepth.sample(uv).level(0.0).r;
    const out = vec4(1.0, 1.0, 0.0, 1.0).toVar();

    // 跳過遠方太空背景（rawD 接近 1.0）
    If(rawD.lessThan(0.99985), () => {
      const zC = linearizeDepth(rawD, uProj.z, uProj.w);
      const pC = viewPosFromUV(uv, zC, uProj.x, uProj.y);

      // 以左右／上下最小深度差重建視角法線，徹底避免物體輪廓邊緣出現黑邊光環
      const uL = uv.sub(vec2(uPx.x, 0.0));
      const uR = uv.add(vec2(uPx.x, 0.0));
      const uD = uv.add(vec2(0.0, uPx.y));
      const uU = uv.sub(vec2(0.0, uPx.y));
      const zL = sampleZ(uL);
      const zR = sampleZ(uR);
      const zD = sampleZ(uD);
      const zU = sampleZ(uU);
      const pX = select(abs(zR.sub(zC)).lessThan(abs(zL.sub(zC))), viewPosFromUV(uR, zR, uProj.x, uProj.y).sub(pC), pC.sub(viewPosFromUV(uL, zL, uProj.x, uProj.y)));
      const pY = select(abs(zU.sub(zC)).lessThan(abs(zD.sub(zC))), viewPosFromUV(uU, zU, uProj.x, uProj.y).sub(pC), pC.sub(viewPosFromUV(uD, zD, uProj.x, uProj.y)));
      const N = normalize(cross(pX, pY));

      // 交錯梯度噪點（Interleaved Gradient Noise）旋轉 6 方向採樣盤，消除帶紋
      const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
      const baseAng = ign.mul(6.2831853);
      const jitterR = fract(ign.mul(17.31));

      // 自適應螢幕半徑（近距離機甲/座艙/都市峽谷 12~20px，遠距星球縮窄避免大球體產生假暗影）
      const pxRad = mix(float(20.0), float(8.0), smoothstep(0.6, 4.5, zC));
      const maxWorldR = max(zC.mul(0.085), 0.012);

      const occ = float(0.0).toVar();
      const DIRS = 4;
      const STEPS = 2;

      for (let d = 0; d < DIRS; d++) {
        const ang = baseAng.add(float((d * Math.PI * 2) / DIRS));
        const dir = vec2(cos(ang), sin(ang)).mul(uPx).mul(pxRad);
        const maxSin = float(0.0).toVar();
        for (let s = 1; s <= STEPS; s++) {
          const frac = float(s - 0.35).add(jitterR.mul(0.55)).div(float(STEPS));
          const su = snap(uv.add(dir.mul(frac)));
          const sRaw = tDepth.sample(clamp(su, vec2(0.001), vec2(0.999))).level(0.0).r;
          If(sRaw.lessThan(0.99985), () => {
            const zS = linearizeDepth(sRaw, uProj.z, uProj.w);
            const pS = viewPosFromUV(su, zS, uProj.x, uProj.y);
            const diff = pS.sub(pC);
            const dist = length(diff);
            If(dist.greaterThan(1e-4).and(dist.lessThan(maxWorldR)), () => {
              const elev = dot(diff.div(dist), N).sub(0.14);
              const falloff = float(1.0).sub(smoothstep(maxWorldR.mul(0.35), maxWorldR, dist));
              maxSin.assign(max(maxSin, clamp(elev, 0.0, 1.0).mul(falloff)));
            });
          });
        }
        occ.addAssign(maxSin);
      }

      const ao = clamp(float(1.0).sub(occ.div(float(DIRS)).mul(uStrength)), 0.16, 1.0);
      out.assign(vec4(ao, clamp(zC.div(12.0), 0.0, 1.0), 0.0, 1.0));
    });

    return out;
  });

  return makePassMat(frag(), U);
}

/** 2. 深度邊緣保持 3×3 雙邊模糊 Pass（抹平半解析噪點同時保持摩天樓與機甲邊緣絕對銳利） */
export function createGTAOBlurMat(U: Record<string, any>) {
  const tAO = refTex2D(U.tAO);
  const tScene = refTex2D(U.tScene);
  const uPx = refU(U.uPx, 'vec2'); // 半解析 1/w, 1/h

  const frag = Fn(() => {
    const uv = passUV();
    const center = tAO.sample(uv).level(0.0);
    const cAO = center.r;
    const cZ = center.g;
    const sum = cAO.mul(2.0).toVar();
    const wSum = float(2.0).toVar();

    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        if (x === 0 && y === 0) continue;
        const s = tAO.sample(clamp(uv.add(vec2(x, y).mul(uPx)), vec2(0.001), vec2(0.999))).level(0.0);
        const dz = abs(s.g.sub(cZ)).div(max(cZ, 0.004));
        const spatial = x !== 0 && y !== 0 ? 0.65 : 1.0;
        const w = float(spatial).mul(smoothstep(0.08, 0.008, dz));
        sum.addAssign(s.r.mul(w));
        wSum.addAssign(w);
      }
    }

    // B＝這裡該不該變暗：會發光的地方（恆星、霓虹、熔岩）不壓暗。座艙裡由 merge.ts 用
    const s = tScene.sample(uv).level(0.0).rgb;
    const lum = max(s.r, max(s.g, s.b));
    return vec4(sum.div(wSum), cZ, float(1.0).div(float(1.0).add(lum.mul(lum).mul(0.95))), 1.0);
  });

  return makePassMat(frag(), U);
}
