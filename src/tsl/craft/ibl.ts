/* ───────────── 動態太空 HDRI / IBL 探針著色器（A1：真實星雲＋4K 行星地表/雲層/夜燈/熔岩＋行星環＋高能恆星日冕＋爆炸火光） ───────────── */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU, square } from '../helpers';
import { hot } from '../lib/ramp';

const {
  Fn,
  If,
  float,
  vec2,
  vec3,
  vec4,
  abs,
  sqrt,
  pow,
  exp,
  sin,
  cos,
  acos,
  atan,
  dot,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  fract,
} = TSL as any;

/** 世界方向向量 d → 等距圓柱貼圖 UV（與 sky-bake / starSky 座標定義完全一致） */
export const dirToEquirectUV = (d: any) =>
  vec2(atan(d.z, d.x.negate()).div(6.2831853), float(1.0).sub(acos(clamp(d.y, -1.0, 1.0)).div(3.14159265)));

/** 依粗糙度從預過濾動態太空 HDRI Mipmap 取樣環境輻射度（ro ∈ [0, 1]） */
export const sampleSpaceIBL = (tIBL: any, worldDir: any, roughness: any) => {
  const d = normalize(worldDir);
  const uv = dirToEquirectUV(d);
  const r = clamp(roughness, 0.0, 1.0);
  // 256×128 具有 8 層 mip（0..7）；鏡面 (ro=0) 取 mip 0，粗糙金屬 (ro=0.7) 取 mip ~4.5
  const mip = r.mul(r).mul(5.8);
  return tIBL.sample(uv).level(mip).rgb;
};

/** 從最高階 Mipmap 取樣低頻太空 HDRI 漫反射輻照度（帶真實星球反光色、恆星暖光與星雲冷光） */
export const sampleSpaceIrradiance = (tIBL: any, worldNormal: any) => {
  const d = normalize(worldNormal);
  const uv = dirToEquirectUV(d);
  return min(tIBL.sample(uv).level(6.2).rgb, vec3(0.45));
};

/** 360° 動態太空 HDRI 烘焙材質（單次全螢幕 256×128 Pass，自動產生硬體 Mipmap 供任意粗糙度查詢） */
export function createSpaceIBLBakeMat(U: Record<string, any>) {
  const tS0 = refTex2D(U.tS0);
  const tS1 = refTex2D(U.tS1);
  const uSkyM = refU(U.uSkyM, 'float');
  const tA = refTex2D(U.tA);
  const tB = refTex2D(U.tB);
  const tC = refTex2D(U.tC);
  const tH = refTex2D(U.tH);
  const uInvW = refU(U.uInvW, 'mat3');
  const uC0 = refU(U.uC0, 'vec4');
  const uSunW = refU(U.uSunW, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAirC = refU(U.uAirC, 'vec3');
  const uCity = refU(U.uCity, 'vec3');
  const uGnd = refU(U.uGnd, 'vec3');
  const uGlow = refU(U.uGlow, 'vec3');
  const uEmb = refU(U.uEmb, 'vec3');
  const uFlash = refU(U.uFlash, 'vec3');
  const uCloud = refU(U.uCloud, 'float');
  const uCloudRot = refU(U.uCloudRot, 'float');
  const uRing = refU(U.uRing, 'float');
  const uLava = refU(U.uLava, 'float');
  const uHot = refU(U.uHot, 'float');

  const frag = Fn(() => {
    const vUv = passUV();
    // 與 sky-bake.frag 完全一致的球面方向編碼
    const theta = float(3.14159265).mul(float(1.0).sub(vUv.y));
    const phi = vUv.x.mul(6.2831853);
    const d = normalize(vec3(cos(phi).negate().mul(sin(theta)), cos(theta), sin(phi).mul(sin(theta))));

    // 1. 深邃星空與星雲背景（保留暗黑太空基底，僅提亮星核與星雲亮部作為金屬反光點）
    const skyRaw = mix(tS0.sample(vUv).level(0.0).rgb, tS1.sample(vUv).level(0.0).rgb, uSkyM);
    const c = skyRaw.mul(0.68).add(max(skyRaw.sub(0.35), vec3(0.0)).mul(1.6)).toVar();

    // 2. 銳利緊緻的恆星圓盤（避免寬暈污染低頻 mip，僅在低粗糙度金屬與玻璃上產生精準高光）
    const ds = max(dot(d, uSunW), 0.0);
    const sunDisc = pow(ds, 420.0).mul(14.0).add(pow(ds, 64.0).mul(0.75));
    c.addAssign(uSunC.mul(sunDisc));

    // 3. 實時光線追蹤當前聚焦 4K 行星（含地表紋理、雲層、海洋太陽反光、夜面城燈、熔岩傷痕、大氣弧光與行星環）
    If(uC0.w.greaterThan(0.5), () => {
      const ro = uC0.xyz;
      const b = dot(ro, d);
      const q = dot(ro, ro);
      const g = b.mul(b).sub(q).add(1.0);
      const sunL = normalize(uInvW.mul(uSunW));

      // 3a. 行星環（先交平面 y=0，再決定是否在星球前方）
      const ringCol = vec3(0.0).toVar();
      const ringA = float(0.0).toVar();
      const ringT = float(1e6).toVar();
      If(uRing.greaterThan(0.01), () => {
        const roL = uInvW.mul(ro);
        const dL = uInvW.mul(d);
        If(abs(dL.y).greaterThan(1e-4), () => {
          const tR = roL.y.negate().div(dL.y);
          If(tR.greaterThan(0.0), () => {
            const hp = roL.add(dL.mul(tR));
            const rr = length(hp.xz);
            const rx = rr.sub(1.34).div(0.91);
            const band = smoothstep(0.0, 0.06, rx)
              .mul(smoothstep(1.0, 0.88, rx))
              .mul(smoothstep(0.0, 0.03, abs(rx.sub(0.56)).sub(0.02)));
            const litR = float(0.15).add(smoothstep(-0.15, 0.25, dot(normalize(hp), sunL)).mul(0.85));
            ringA.assign(band.mul(uRing).mul(0.72));
            ringCol.assign(vec3(0.88, 0.84, 0.78).mul(uSunC).mul(litR).mul(1.6));
            ringT.assign(tR);
          });
        });
      });

      // 3b. 行星本體命中
      const hitT = b.negate().sub(sqrt(max(g, 0.0)));
      const hit = step(0.0, g).mul(step(0.0, hitT));
      If(hit.greaterThan(0.5), () => {
        const pW = normalize(ro.add(d.mul(hitT)));
        const pL = normalize(uInvW.mul(pW));
        const pUv = vec2(fract(atan(pL.z, pL.x.negate()).div(6.2831853)), float(1.0).sub(acos(clamp(pL.y, -1.0, 1.0)).div(3.14159265)));
        const cUv = vec2(fract(pUv.x.add(uCloudRot)), pUv.y);

        const texA = tA.sample(pUv).level(2.0).rgb;
        const texB = tB.sample(pUv).level(2.0);
        const texC = tC.sample(cUv).level(2.0).r;
        const texH = tH.sample(pUv).level(1.0).r;

        const ndl = dot(pL, sunL);
        const day = smoothstep(-0.08, 0.45, ndl);
        const sunset = exp(square(ndl.sub(0.05).mul(5.5)).negate());

        // 地表 + 雲層混合（控制物理反照率不爆白，讓裝甲映出濃郁海藍、陸地綠與清晰雲紋）
        const cloudMask = clamp(texC.mul(uCloud), 0.0, 0.88);
        const surfAlb = mix(pow(max(texA, vec3(0.0)), vec3(1.18)).mul(0.85).add(uGnd.mul(0.08)), vec3(0.82, 0.85, 0.9), cloudMask);
        const sunTint = mix(uSunC, uSunC.mul(vec3(1.4, 0.68, 0.32)), sunset.mul(0.6));
        const pCol = surfAlb.mul(sunTint.mul(max(ndl, 0.0).mul(1.15).add(0.008))).toVar();

        // 海洋太陽鏡面反射（讓機甲腹部映出波光粼粼的海面高光！）
        const water = texB.g.mul(float(1.0).sub(uLava)).mul(float(1.0).sub(cloudMask));
        const hW = normalize(sunL.sub(normalize(uInvW.mul(d))));
        const oceanSpec = pow(max(dot(pL, hW), 0.0), 64.0).mul(water).mul(day).mul(2.2);
        pCol.addAssign(uSunC.mul(oceanSpec));

        // 夜面城市燈火與熔岩／傷痕熱光
        const night = smoothstep(0.1, -0.15, ndl);
        pCol.addAssign(uCity.mul(texB.r).mul(night).mul(1.6));
        pCol.addAssign(hot(texB.g.mul(0.75)).mul(uLava).mul(0.7));
        pCol.addAssign(hot(texH.mul(1.1)).mul(uHot).mul(1.4));
        pCol.addAssign(uGlow.mul(0.45));

        // 星球邊緣瑞利藍光大氣散射
        const rimView = float(1.0).sub(max(dot(pW, d.negate()), 0.0));
        const rimPow = pow(clamp(rimView, 0.0, 1.0), 3.6);
        pCol.addAssign(uAirC.mul(uSunC).mul(rimPow).mul(float(0.05).add(day.mul(1.45))));

        // B2 極區磁層極光微弱環境回照（飛越兩極上空時，機甲與星艦裝甲邊緣映出翠青／紫羅蘭極光）
        const poleBand = exp(square(abs(pL.y).sub(0.865).mul(14.0)).negate());
        const aurCol = mix(vec3(0.12, 0.95, 0.58), vec3(0.55, 0.22, 0.95), smoothstep(0.83, 0.92, abs(pL.y)));
        pCol.addAssign(aurCol.mul(poleBand).mul(night.mul(0.85).add(0.15)).mul(0.45));

        // 若行星環在星球後方則被遮擋，在星球前方則疊加
        const frontRing = step(ringT, hitT).mul(ringA);
        c.assign(mix(pCol, ringCol, frontRing));
      }).Else(() => {
        // 未命中星球：疊加行星環＋外圍大氣光暈弧
        c.assign(mix(c, ringCol, ringA));
        const missDist = sqrt(max(q.sub(b.mul(b)), 0.0));
        const halo = exp(max(missDist.sub(1.0), 0.0).negate().mul(16.0)).mul(step(b, 0.0));
        const closestDir = normalize(ro.add(d.mul(b.negate())));
        const haloDay = smoothstep(-0.22, 0.55, dot(closestDir, uSunW));
        c.addAssign(uAirC.mul(uSunC).mul(halo).mul(float(0.04).add(haloDay.mul(1.55))));
      });
    });

    // 4. 岩漿餘光與武器爆炸全域閃光（即時映在機甲與座艙金屬上）
    c.addAssign(uEmb.mul(0.45).add(uFlash.mul(1.2)));

    return vec4(min(c, vec3(16.0)), 1.0);
  });

  return makePassMat(frag(), U);
}
