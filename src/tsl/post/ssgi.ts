/* ───────────── Phase 2E #2：半解析螢幕空間全域光照（SSGI）＋深度保邊雙邊降噪 ─────────────
   採樣場景顏色與深度緩衝，沿旋轉黃金角地平線方向累計餘弦加權間接反光（Color Bleed）：
   - 熔岩、雷射、火球、都市燈海會自然把橘紅／青藍間接色光染上機甲腹面、座艙框與鄰近建築
   - 輸出 alpha 存線性正規化深度，供 5-tap 雙邊濾波精準保留幾何邊界、不向黑空滲色 */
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
  sin,
  cos,
  dot,
  cross,
  length,
  normalize,
  exp,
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

/** 1. 半解析 SSGI 採樣 Pass（輸出 rgb = 間接反彈輻射度, a = 線性正規化深度） */
export function createSSGIMat(depthTexture: any, U: Record<string, any>) {
  const tDepth = texture(depthTexture);
  const tColor = refTex2D(U.tColor);
  const uPx = refU(U.uPx, 'vec2');
  const uProj = refU(U.uProj, 'vec4'); // (tanHalfX, tanHalfY, near, far)
  const uParam = refU(U.uParam, 'vec4'); // (dirs, steps, framePhase, strength)

  const sampleZ = (u: any) =>
    linearizeDepth(tDepth.sample(clamp(u, vec2(0.001), vec2(0.999))).level(0.0).r, uProj.z, uProj.w);

  const frag = Fn(() => {
    const uv = passUV();
    const rawD = tDepth.sample(uv).level(0.0).r;
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    If(rawD.lessThan(0.9998), () => {
      const zC = linearizeDepth(rawD, uProj.z, uProj.w);
      const zNorm = clamp(zC.div(uProj.w), float(0.0), float(1.0));
      out.a.assign(zNorm);

      // 僅對中近距離主體（座艙、機甲、低空山谷、都市高樓）計算高 CP 值間接反彈
      If(zC.lessThan(28.0), () => {
        const pC = viewPosFromUV(uv, zC, uProj.x, uProj.y);

        // 最小深度梯度重建平滑視角法線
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

        // 交錯梯度噪點 + 時域相位旋轉（交由雙邊濾波＋TAAU 洗淨）
        const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
        const baseAng = ign.add(uParam.z).mul(6.2831853);
        const maxRadPx = clamp(float(58.0).div(max(zC, 0.45)), float(14.0), float(46.0));
        const maxWorldR = max(zC.mul(0.45), float(0.08));

        const dirs = int(uParam.x);
        const steps = int(uParam.y);
        const acc = vec3(0.0).toVar();
        const wSum = float(0.0).toVar();

        Loop({ start: int(0), end: int(4), type: 'int', name: 'd' }, ({ d }: any) => {
          If(d.greaterThanEqual(dirs), () => {
            Break();
          });
          const ang = baseAng.add(float(d).mul(6.2831853).div(max(uParam.x, float(1.0))));
          const dir = vec2(cos(ang), sin(ang)).mul(uPx).mul(maxRadPx);
          const maxSin = float(-0.02).toVar();

          Loop({ start: int(1), end: int(5), type: 'int', name: 's' }, ({ s }: any) => {
            If(s.greaterThan(steps), () => {
              Break();
            });
            const f = float(s).sub(0.35).add(fract(ign.mul(13.7)).mul(0.55)).div(max(uParam.y, float(1.0)));
            const su = uv.add(dir.mul(f));
            If(
              su.x.greaterThan(0.003).and(su.x.lessThan(0.997)).and(su.y.greaterThan(0.003)).and(su.y.lessThan(0.997)),
              () => {
                const rawS = tDepth.sample(su).level(0.0).r;
                If(rawS.lessThan(0.9998), () => {
                  const zS = linearizeDepth(rawS, uProj.z, uProj.w);
                  const pS = viewPosFromUV(su, zS, uProj.x, uProj.y);
                  const diff = pS.sub(pC);
                  const dist = length(diff);
                  If(dist.greaterThan(1e-3).and(dist.lessThan(maxWorldR)), () => {
                    const nd = dot(diff.div(dist), N);
                    If(nd.greaterThan(0.08).and(nd.greaterThan(maxSin)), () => {
                      const vis = nd.sub(max(maxSin, float(0.0)));
                      const falloff = float(1.0).sub(clamp(dist.div(maxWorldR), float(0.0), float(1.0)));
                      const col = min(tColor.sample(su).level(0.0).rgb, vec3(3.2));
                      acc.addAssign(col.mul(vis.mul(falloff).mul(falloff)));
                      maxSin.assign(nd);
                    });
                  });
                });
              },
            );
          });
          wSum.addAssign(1.0);
        });

        const distFade = smoothstep(float(28.0), float(10.0), zC);
        out.rgb.assign(acc.div(max(wSum, float(1.0))).mul(uParam.w).mul(distFade));
      });
    });

    return out;
  });

  return makePassMat(frag(), U);
}

/** 2. 深度保邊雙邊濾波 Pass（消除半解析旋轉噪點，同時防止間接光滲出輪廓邊緣） */
export function createSSGIBlurMat(U: Record<string, any>) {
  const tSSGI = refTex2D(U.tSSGI);
  const uPx = refU(U.uPx, 'vec2');

  const frag = Fn(() => {
    const uv = passUV();
    const center = tSSGI.sample(uv).level(0.0);
    const zC = center.a;
    const sum = center.rgb.mul(0.28).toVar();
    const wTot = float(0.28).toVar();

    const offsets: [number, number, number][] = [
      [1.5, 0.0, 0.18],
      [-1.5, 0.0, 0.18],
      [0.0, 1.5, 0.18],
      [0.0, -1.5, 0.18],
      [1.5, 1.5, 0.12],
      [-1.5, -1.5, 0.12],
      [1.5, -1.5, 0.12],
      [-1.5, 1.5, 0.12],
    ];

    for (const [ox, oy, kw] of offsets) {
      const su = clamp(uv.add(vec2(uPx.x.mul(ox), uPx.y.mul(oy))), vec2(0.001), vec2(0.999));
      const s = tSSGI.sample(su).level(0.0);
      const dz = abs(s.a.sub(zC)).mul(85.0);
      const w = exp(dz.mul(dz).negate()).mul(kw);
      sum.addAssign(s.rgb.mul(w));
      wTot.addAssign(w);
    }

    return vec4(sum.div(max(wTot, float(1e-4))), zC);
  });

  return makePassMat(frag(), U);
}
