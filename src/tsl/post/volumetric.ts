/* ───────────── B1：3D 體積太空星雲、行星本影光柱與低空峽谷霧海（純黑深空雕刻版） ─────────────
   設計準則（經實機截圖校準）：
   - 空曠太空背景要保持純黑（看向太陽時最容易變灰，改了就拍一張比）；
   - 僅在高密度 3D 流動星雲絮帶（pow(smoothstep(0.62, 0.90), 2.4)）與逆光行星本影光柱（Umbra/Penumbra）浮現立體光塵；
   - 低空都市星僅將大氣霧海緊貼於摩天樓峽谷底部（h < 0.042），絕不沖淡高空平流層深藍天際。 */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';
import { fbm, vn } from '../lib/noise';

const {
  Fn,
  If,
  Loop,
  float,
  int,
  vec2,
  vec3,
  vec4,
  abs,
  pow,
  exp,
  dot,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  fract,
  select,
  texture,
  screenCoordinate,
  uniform,
} = TSL as any;

const uOne: any = uniform(1.0, 'float');

/** 1. 1/4 解析度 3D 體積空間場主 Pass */
export function createVolumetricMat(depthTexture: any, U: Record<string, any>) {
  const tDepth = texture(depthTexture);
  const uInvVP = refU(U.uInvVP, 'mat4');
  const uCamPos = refU(U.uCamPos, 'vec3');
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAtmC = refU(U.uAtmC, 'vec3');
  const uCityC = refU(U.uCityC, 'vec3');
  /** (uAir, uCrit, uHot, hasCity) */
  const uPlanetP = refU(U.uPlanetP, 'vec4');
  /** (time, steps, hasPlanet, overK) */
  const uParam = refU(U.uParam, 'vec4');

  const frag = Fn(() => {
    const uv = passUV();
    const rawD = tDepth.sample(uv).level(0.0).r;
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    // 座艙遮罩（depth = 0.0）直接跳過，零滲色進座艙框內
    const isMask = uParam.w.greaterThan(0.5).and(rawD.lessThan(0.0005));
    If(isMask.not(), () => {
      const ndcX = uv.x.mul(2.0).sub(1.0);
      const ndcY = float(1.0).sub(uv.y.mul(2.0));

      const farClip = uInvVP.mul(vec4(ndcX, ndcY, 1.0, 1.0));
      const farWorld = farClip.xyz.div(max(abs(farClip.w), 1e-5));
      const rayDir = normalize(farWorld.sub(uCamPos));

      const hitClip = uInvVP.mul(vec4(ndcX, ndcY, rawD, 1.0));
      const hitWorld = hitClip.xyz.div(max(abs(hitClip.w), 1e-5));
      const rawDist = select(rawD.lessThan(0.9998), length(hitWorld.sub(uCamPos)), float(15.0));
      const maxDist = min(rawDist, float(15.0));
      const camDist = length(uCamPos);
      const hasPlanet = uParam.z;

      const lowAlt = smoothstep(1.32, 1.14, camDist).mul(hasPlanet);
      const spaceAlt = float(1.0).sub(lowAlt);

      // 緊緻太陽前向散射（僅在逆光看往太陽方向時亮起光柱，其餘方向保持深空純黑）
      const mu = dot(rayDir, uSun);
      const fwdCone = pow(max(mu, 0.0), 5.0);
      const g1 = float(0.68);
      const hgFwd = float(1.0).sub(g1.mul(g1)).div(pow(max(float(1.0).add(g1.mul(g1)).sub(mu.mul(g1).mul(2.0)), 0.05), 1.5)).mul(0.055);

      const ign = fract(
        float(52.9829189).mul(
          fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)).add(fract(uParam.x.mul(0.6180339)).mul(7.13))),
        ),
      );

      const tNear = mix(float(0.24), float(0.015), lowAlt);
      const tFar = min(maxDist, mix(float(13.5), float(1.2), lowAlt));

      If(tFar.greaterThan(tNear.add(0.008)), () => {
        const stepsF = max(uParam.y, 4.0);
        const stepsI = int(stepsF).add(int(uOne).sub(int(1))).toVar();
        const span = tFar.sub(tNear);
        const acc = vec3(0.0).toVar();
        const trans = float(1.0).toVar();
        const tDrift = uParam.x.mul(0.012);

        const nebCool = mix(vec3(0.035, 0.13, 0.28), uAtmC.mul(0.35).add(vec3(0.02, 0.07, 0.16)), 0.45);
        const nebWarm = vec3(0.26, 0.09, 0.15).add(uSunC.mul(0.1));
        const dustTint = mix(vec3(0.55, 0.78, 1.0), uSunC, 0.62);
        const airK = clamp(uPlanetP.x, 0.0, 1.5).mul(float(1.0).sub(uPlanetP.y.mul(0.75)));

        Loop({ start: int(0), end: stepsI, type: 'int', name: 'i' }, ({ i }: any) => {
          const f0 = float(i).add(ign).div(stepsF);
          const fPow = mix(f0.mul(f0), f0, 0.35);
          const fNext = float(i).add(1.0).div(stepsF);
          const fNextPow = mix(fNext.mul(fNext), fNext, 0.35);
          const fPrev = float(i).div(stepsF);
          const fPrevPow = mix(fPrev.mul(fPrev), fPrev, 0.35);
          const dt = max(fNextPow.sub(fPrevPow), 0.02).mul(span);
          const t = tNear.add(fPow.mul(span));
          const p = uCamPos.add(rayDir.mul(t));
          const r = length(p);

          // 行星真實 3D 圓柱本影切割（Planet Shadow Cone）
          const projSun = dot(p, uSun);
          const perpSun = length(p.sub(uSun.mul(projSun)));
          const shadowEdge = smoothstep(0.97, 1.1, perpSun);
          const inShadow = select(projSun.lessThan(0.0).and(hasPlanet.greaterThan(0.5)), shadowEdge, float(1.0));
          const penumbraWarm = select(
            projSun.lessThan(0.0).and(hasPlanet.greaterThan(0.5)),
            smoothstep(0.96, 1.03, perpSun).mul(smoothstep(1.13, 1.03, perpSun)),
            float(0.0),
          );

          const stepLit = vec3(0.0).toVar();
          const stepDen = float(0.0).toVar();

          // ── A. 太空稀疏雕刻 3D 星雲絮帶 ＋ 逆光本影光束（絕不覆蓋均勻灰霧！）──
          If(spaceAlt.greaterThan(0.01), () => {
            const outPlanet = smoothstep(1.06, 1.38, r);
            const q1 = p.mul(0.28).add(vec3(tDrift, tDrift.mul(-0.35), tDrift.mul(0.6)));
            const n1 = fbm(q1, int(3));
            const n2 = vn(p.mul(0.85).sub(vec3(tDrift.mul(1.6), 0.0, tDrift)));
            // 高門檻雕刻：僅保留有形的立體星雲絲帶，其餘 75% 深空區域嚴格歸零保持純黑
            const wisp = pow(smoothstep(0.6, 0.89, n1.mul(0.7).add(n2.mul(0.3))), 2.3);
            const diskBand = exp(abs(p.y).negate().mul(0.55)).mul(smoothstep(14.0, 2.0, r));
            // 光柱只留在貼近大氣的那一圈。衰減太慢的話鏡頭自己也泡在裡面，看向太陽時整片太空會變灰
            const shaftDust = exp(max(r.sub(1.05), 0.0).negate().mul(6.0))
              .mul(hasPlanet)
              .mul(airK.mul(0.6).add(0.4))
              .mul(fwdCone);

            const dSpace = wisp.mul(0.024).mul(float(0.35).add(diskBand.mul(1.25))).add(shaftDust.mul(0.018)).mul(outPlanet).mul(spaceAlt);
            const nebCol = mix(nebCool, nebWarm, smoothstep(0.42, 0.82, n2));
            const sunShaft = dustTint.mul(inShadow).mul(hgFwd.mul(2.1).add(fwdCone.mul(0.45))).mul(uSunC);
            const penCol = vec3(0.95, 0.36, 0.16).mul(penumbraWarm).mul(fwdCone).mul(0.45);
            stepLit.addAssign(nebCol.mul(float(0.35).add(inShadow.mul(0.65))).add(sunShaft).add(penCol).mul(dSpace));
            stepDen.addAssign(dSpace);
          });

          // ── B. 低空都市峽谷底層薄霧（緊貼地表 h < 0.042，保留上方深邃平流層天穹）──
          If(lowAlt.greaterThan(0.01), () => {
            const h = max(r.sub(1.0), 0.0);
            const hFade = exp(h.negate().mul(72.0)).mul(smoothstep(0.055, 0.004, h));
            const fLow = vn(p.mul(42.0).add(vec3(tDrift.mul(4.0), 0.0, tDrift.mul(-3.0))));
            const dLow = hFade.mul(float(0.45).add(fLow.mul(0.9))).mul(airK.mul(0.7).add(0.3)).mul(0.24).mul(lowAlt);

            const sunUp = smoothstep(-0.08, 0.25, dot(normalize(p), uSun));
            const hasCity = uPlanetP.w;
            const skyMist = mix(vec3(0.04, 0.1, 0.24), uAtmC.mul(0.42).add(vec3(0.05, 0.1, 0.22)), sunUp);
            const warmSun = uSunC.mul(vec3(1.15, 0.78, 0.45)).mul(hgFwd.mul(2.4).add(0.18)).mul(sunUp).mul(inShadow);
            const cityMist = mix(uCityC.mul(vec3(1.2, 0.62, 0.28)), vec3(0.14, 0.58, 0.95), fLow)
              .mul(exp(h.negate().mul(120.0)))
              .mul(hasCity)
              .mul(0.55);

            stepLit.addAssign(skyMist.mul(0.32).add(warmSun.mul(0.52)).add(cityMist).mul(dLow));
            stepDen.addAssign(dLow);
          });

          acc.addAssign(trans.mul(stepLit).mul(dt));
          trans.mulAssign(exp(stepDen.mul(dt).negate().mul(0.9)));
        });

        out.assign(vec4(min(acc, vec3(0.42)), clamp(rawDist.div(15.0), 0.0, 1.0)));
      }).Else(() => {
        out.assign(vec4(0.0, 0.0, 0.0, clamp(rawDist.div(15.0), 0.0, 1.0)));
      });
    });

    return out;
  });

  return makePassMat(frag(), U);
}

/** 2. 深度邊緣感知 3×3 雙邊升採樣濾波 */
export function createVolumetricBlurMat(U: Record<string, any>) {
  const tVol = refTex2D(U.tVol);
  const uPx = refU(U.uPx, 'vec2');

  const frag = Fn(() => {
    const uv = passUV();
    const center = tVol.sample(uv).level(0.0);
    const cDepth = center.a;
    const sum = center.rgb.mul(2.0).toVar();
    const wSum = float(2.0).toVar();

    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        if (x === 0 && y === 0) continue;
        const su = clamp(uv.add(vec2(x, y).mul(uPx)), vec2(0.002), vec2(0.998));
        const s = tVol.sample(su).level(0.0);
        const dz = abs(s.a.sub(cDepth));
        const w = exp(dz.mul(-32.0)).mul(x === 0 || y === 0 ? 1.0 : 0.65);
        sum.addAssign(s.rgb.mul(w));
        wSum.addAssign(w);
      }
    }

    return vec4(sum.div(max(wSum, 1e-4)), cDepth);
  });

  return makePassMat(frag(), U);
}
