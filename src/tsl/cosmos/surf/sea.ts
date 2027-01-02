/* ───────────── 海面：浪、太陽碎金、天空倒影與白沫 ───────────── */
import * as TSL from 'three/tsl';
import { SEA_FAR, SLIM } from '../../../js/aaa';
import { seaWaves } from '../waves';
import { sampleSpaceIBL } from '../../craft/ibl';
import { modelWorldMatrix } from '../../helpers';
import type { Nodes, Skin } from './bind';

const {
  If,
  float,
  vec3,
  mat3,
  pow,
  sin,
  cos,
  dot,
  normalize,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  select,
} = TSL as any;

/** 海面 */
export function seaOn(S: Skin, { water, p, N, camLen, n1, n2, E, No, n3, V, sunc, sd, sh, skyl, nd, c }: Nodes) {
  const { uAAA, uOceanFFT, ctx, tOcean, uIBL, tIBL, vnG } = S;
  If(water.greaterThan(0.0), () => {
    const nW = normalize(p.add(N.sub(p).mul(mix(0.55, 0.78, uAAA)))).toVar();
    const waveCrest = float(0.0).toVar();
    const fftFoam = float(0.0).toVar();
    const fftActive = float(0.0).toVar();
    If(uAAA.greaterThan(0.5), () => {
      const closeW = smoothstep(4.2, 1.12, camLen);
      const ultraW = smoothstep(2.15, 1.06, camLen);
      // 手機：遠看時浪只有 0.035 的起伏，看不出來就不取樣
      const rolling = SLIM ? uOceanFFT.greaterThan(0.5).and(camLen.lessThan(SEA_FAR)) : uOceanFFT.greaterThan(0.5);
      If(rolling, () => {
        // 真即時 Compute 2D FFT 物理波場（三級聯球面三平面取樣：遠洋長湧＋中空交叉浪＋雲下超近細碎毛細波，徹底消除糊感與單一週期）
        fftActive.assign(1.0);
        const { sx, sz, hFFT, fRaw } = seaWaves({ p, tOcean, time: ctx.uTime, camLen, n1, n2 });
        // 雲下近距離加強立體浪脊陰影，軌道距離保持絲緞般平滑光澤
        const waveAmp = mix(float(SLIM ? 0.0 : 0.035), float(0.46), smoothstep(SLIM ? SEA_FAR : 2.4, 1.04, camLen));
        nW.assign(normalize(nW.add(E.mul(sx).add(No.mul(sz)).mul(waveAmp))));
        waveCrest.assign(smoothstep(float(0.25), float(2.2), clamp(hFFT, float(-4.0), float(4.0))).mul(closeW));
        fftFoam.assign(clamp(fRaw, float(0.0), float(1.0)));
      }).ElseIf(uOceanFFT.lessThan(0.5), () => {
        // 安全降級備援（FFT 尚未就緒前）
        const tw = ctx.uTime;
        const u1 = dot(p, vec3(0.76, 0.34, 0.55))
          .mul(260.0)
          .add(tw.mul(0.65))
          .add(n1.mul(4.5));
        const u2 = dot(p, vec3(-0.48, 0.62, 0.62))
          .mul(480.0)
          .sub(tw.mul(0.95))
          .add(n2.mul(5.2));
        const u3 = dot(p, vec3(0.28, -0.78, 0.56))
          .mul(1150.0)
          .add(tw.mul(1.65))
          .add(n3.mul(6.0));
        const wSlopeE = cos(u1).mul(0.055).add(cos(u2).mul(0.036)).add(cos(u3).mul(0.024).mul(ultraW));
        const wSlopeN = sin(u1.mul(1.07).add(1.3))
          .mul(0.048)
          .sub(cos(u2.mul(0.93)).mul(0.042))
          .add(sin(u3).mul(0.022).mul(ultraW));
        const waveAmp = float(0.22).add(closeW.mul(1.15));
        nW.assign(normalize(nW.add(E.mul(wSlopeE).add(No.mul(wSlopeN)).mul(waveAmp))));
        waveCrest.assign(clamp(sin(u1).mul(0.5).add(sin(u2).mul(0.35)).add(n3.mul(0.35)), 0.0, 1.0).mul(closeW));
      });
    });
    const hW = normalize(ctx.uSun.add(V));
    const nh = max(dot(nW, hW), 0.0);
    const A = float(0.021).add(n1.mul(n1).mul(0.03));
    const D = nh.mul(nh).mul(A.sub(1.0)).add(1.0);
    const omVH = float(1.0).sub(max(dot(V, hW), 0.0));
    const F = float(0.022).add(pow(max(omVH, 0.0), 5.0).mul(0.978));
    // 柔和視角餘弦（避免陡峭掠射角浪背在 nv=0.06 硬截斷產生亮藍島狀色塊）
    const nvRaw = max(dot(nW, V), 0.0);
    const nv = max(nvRaw, 0.06);
    const nvVis = smoothstep(0.0, 0.22, nvRaw);
    const specBase = sunc
      .mul(
        min(
          A.div(D.mul(D))
            .mul(F)
            .mul(0.3)
            .mul(smoothstep(-0.02, 0.12, sd))
            .div(nv.add(0.12)),
          4.0,
        ),
      )
      .mul(float(0.55).add(n3.mul(0.9)))
      .mul(sh);
    // 銳利鑽石碎浪太陽反光瓣（在深藍寶石海面上形成電影級夕陽碎金與正午太陽耀斑）
    const aSharp = float(0.0028).add(n3.mul(0.0036));
    const dSharp = nh.mul(nh).mul(aSharp.sub(1.0)).add(1.0);
    const specGlint = sunc
      .mul(
        min(
          aSharp
            .div(dSharp.mul(dSharp))
            .mul(F)
            .mul(0.32)
            .mul(smoothstep(-0.02, 0.14, sd))
            .div(nv.add(0.08)),
          6.0,
        ),
      )
      .mul(float(0.55).add(n1.mul(n3).mul(1.25)))
      .mul(sh)
      .mul(uAAA);
    const nvSky = mix(float(0.16), float(1.0), nvVis).mul(max(nvRaw, 0.12));
    const fresPow = pow(clamp(float(1.0).sub(mix(nv, nvSky, uAAA)), 0.0, 1.0), 4.2);
    const skyRefl = skyl.mul(float(0.03).add(fresPow.mul(mix(0.5, 0.95, uAAA)))).toVar();

    // 《星際效應》克制物理液態反射＋浪尖次表面透光＋Jacobian 折疊白沫＋夜面微弱星光水映
    If(uAAA.greaterThan(0.5), () => {
      If(uIBL.greaterThan(0.5), () => {
        const reflLocal = V.negate().sub(nW.mul(dot(V.negate(), nW).mul(2.0)));
        const reflWorld = normalize(mat3(modelWorldMatrix).mul(reflLocal));
        const iblWater = min(sampleSpaceIBL(tIBL, reflWorld, float(0.12).add(n3.mul(0.08))), vec3(2.4));
        const fWater = float(0.022)
          .add(pow(clamp(float(1.0).sub(nvSky), 0.0, 1.0), 4.6).mul(0.62))
          .mul(mix(float(0.35), float(1.0), nvVis));
        // 夜面亦保留微弱真實星空反光（0.18 係數，克制不發假光）
        skyRefl.addAssign(iblWater.mul(fWater).mul(float(0.18).add(smoothstep(-0.15, 0.3, sd).mul(0.82))));
      });
      // 浪尖藍寶石→碧玉透光散射（低調自然，絕不螢光）
      const sssDir = normalize(ctx.uSun.negate().add(nW.mul(0.52)));
      const sssBack = pow(max(dot(V, sssDir), 0.0), 3.4);
      const sssTop = max(dot(nW, ctx.uSun), 0.0).mul(waveCrest);
      const oceanSSS = vec3(0.008, 0.12, 0.18)
        .mul(sssBack.mul(0.45).add(sssTop.mul(0.32)))
        .mul(sunc)
        .mul(sh)
        .mul(smoothstep(-0.04, 0.22, sd))
        .mul(smoothstep(2.2, 1.1, camLen));
      // Jacobian 真折疊白沫＋高頻蕾絲侵蝕（柔和羽化邊緣，杜絕平面亮藍斑塊）
      const closeFoam = smoothstep(1.9, 1.04, camLen);
      const foamBreak = vnG(p.mul(320.0).add(vec3(ctx.uTime.mul(0.006), 0.0, ctx.uTime.mul(-0.004))))
        .mul(0.55)
        .add(n3.mul(0.45));
      const foamRaw = smoothstep(float(0.32), float(0.95), fftFoam.mul(0.75).add(foamBreak.sub(0.45).mul(0.55)));
      const foamLace = foamRaw.mul(foamRaw).mul(smoothstep(0.22, 0.78, foamBreak));
      const foamMask = select(
        fftActive.greaterThan(0.5),
        foamLace.mul(closeFoam),
        float(0.0), // 海浪還沒算好時不畫白沫：備援的波太粗，會變成一片片葉子形的白斑
      );
      const foamCol = vec3(0.84, 0.87, 0.9).mul(sunc.mul(nd.mul(sh).mul(0.85)).add(skyl.mul(0.28)));
      c.addAssign(oceanSSS.add(foamCol.mul(foamMask.mul(0.26))).mul(water));
    });

    c.addAssign(specBase.add(specGlint).add(skyRefl).mul(water));
  });
}
