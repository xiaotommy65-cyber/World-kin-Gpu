/* ───────────── 半解析深度遮蔽體積丁達爾光柱（Volumetric Crepuscular God-Rays, A3） ─────────────
   以恆星螢幕投影座標為中心進行 24 步交錯梯度噪點放射步進，
   結合主場景 DepthTexture（行星、衛星、行星環、摩天樓與 46 骨機甲實時遮蔽光束）與高亮度大氣邊緣／日冕 HDR，
   在太空逆光、行星環縫隙與大氣晨昏弧上產生極具電影感的光柱散射。 */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';

const {
  Fn,
  If,
  float,
  vec2,
  vec3,
  vec4,
  dot,
  length,
  min,
  max,
  clamp,
  fract,
  smoothstep,
  select,
  texture,
  screenCoordinate,
} = TSL as any;

export function createGodRaysMat(depthTexture: any, U: Record<string, any>) {
  const tDepth = texture(depthTexture);
  const tScene = refTex2D(U.tScene);
  /** (sunUvX, sunUvY [top-down RT UV], weight [0..1], strength) */
  const uSunScr = refU(U.uSunScr, 'vec4');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAsp = refU(U.uAsp, 'float');

  const frag = Fn(() => {
    const uv = passUV();
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    If(uSunScr.z.greaterThan(0.005), () => {
      const sunUv = uSunScr.xy;
      // 柔和限制最大放射步距並用平滑距離衰減，徹底消除太陽周圍硬圓邊與半解析網格點陣
      const toSun = sunUv.sub(uv);
      const distAsp = length(toSun.mul(vec2(uAsp, 1.0)));
      const maxSpan = float(0.88);
      const span = min(distAsp, maxSpan);
      const dir = select(distAsp.greaterThan(1e-4), toSun.mul(span.div(distAsp)), vec2(0.0));

      const STEPS = 16;
      const stepVec = dir.div(float(STEPS));
      // 交錯梯度噪點抖動起點（搭配 pipeline.ts 的 4 點旋轉交叉濾波，化為絲滑電影丁達爾光柱）
      const jitter = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));

      const cur = uv.add(stepVec.mul(jitter)).toVar();
      const acc = vec3(0.0).toVar();
      const decay = float(1.0).toVar();

      for (let i = 0; i < STEPS; i++) {
        const su = clamp(cur, vec2(0.002), vec2(0.998));
        const d = tDepth.sample(su).level(0.0).r;
        // 單步能量上限壓至 2.2，避免極小太陽核心只命中偶發抖動步造成螢幕點狀網格
        const sc = min(tScene.sample(su).level(0.0).rgb, vec3(2.2));
        const lum = max(sc.r, max(sc.g, sc.b));

        // 兩種光束來源：
        // 1) 未被前景遮蔽的明亮天空／大氣邊緣／日冕（depth 接近遠裁面且具高亮）
        const skyPass = smoothstep(0.32, 1.45, lum).mul(smoothstep(0.996, 0.9999, d));
        // 2) 超高能自發光核心（太陽盤面、滿段長槍耀斑、大氣亮弧）
        const hdrPass = smoothstep(1.25, 2.2, lum).mul(0.55);
        const emit = max(skyPass, hdrPass);

        acc.addAssign(sc.mul(emit).mul(decay));
        decay.mulAssign(0.92);
        cur.addAssign(stepVec);
      }

      // 依離太陽的距離做柔順光錐衰減（高次平滑收尾至 0，絕無可見圓盤邊界），並在直視太陽正盤面核心收斂強度
      const rNorm = smoothstep(1.05, 0.0, distAsp);
      const radialFalloff = rNorm.mul(rNorm);
      const centerD = tDepth.sample(uv).level(0.0).r;
      const centerSc = tScene.sample(uv).level(0.0).rgb;
      const centerLum = max(centerSc.r, max(centerSc.g, centerSc.b));
      const selfDiscGuard = float(1.0).sub(smoothstep(0.995, 0.9999, centerD).mul(smoothstep(1.2, 2.5, centerLum)).mul(0.62));
      const col = acc
        .div(float(STEPS))
        .mul(uSunScr.z)
        .mul(uSunScr.w)
        .mul(radialFalloff)
        .mul(selfDiscGuard)
        .mul(vec3(0.85, 0.92, 1.0).add(uSunC.mul(0.25)));
      out.assign(vec4(min(col, vec3(1.1)), 1.0));
    });

    return out;
  });

  return makePassMat(frag(), U);
}
