/* ───────────── 銳利方向邊緣抗鋸齒（FXAA 3.11 風格）＋ 保守型深度時間穩定器（Sharp AA + TAA） ─────────────
   解決兩大實戰畫質問題：
   1) 第一人稱頭盔／座艙視角（over.k > 0.05）原先同時關掉 MSAA 與 TAA 導致行星環與艦體鋸齒 →
      改為「所有視角一律執行方向性亞像素邊緣抗鋸齒」，徹底撫平斜線鋸齒同時保留 100% 紋理銳度。
   2) 原先 84% 高歷史權重 TAA 在星艦晃動／行星自轉時會造成拖影糊化 →
      改為極保守時間穩定（最高 0.34 權重 ＋ 嚴格亮度差異排斥 ＋ 緊緻 YCoCg 變異鉗制），
      遠景高樓窗格不閃爍，動態飛船與地表保持刀鋒級清晰度。 */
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
  sqrt,
  dot,
  length,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  select,
  texture,
} = TSL as any;

/** 8 點低差異 Halton(2, 3) 亞像素抖動序列（縮小幅度 0.65× 以兼顧單幀銳度與時間收斂） */
export const HALTON_8: [number, number][] = [
  [0.0, -0.108],
  [-0.162, 0.108],
  [0.162, -0.252],
  [-0.244, -0.036],
  [0.081, 0.18],
  [-0.081, -0.18],
  [0.244, 0.036],
  [-0.284, 0.252],
];

const rgb2ycocg = (c: any) =>
  vec3(
    c.r.mul(0.25).add(c.g.mul(0.5)).add(c.b.mul(0.25)),
    c.r.mul(0.5).sub(c.b.mul(0.5)),
    c.r.mul(-0.25).add(c.g.mul(0.5)).sub(c.b.mul(0.25)),
  );

const ycocg2rgb = (y: any) =>
  max(vec3(y.x.add(y.y).sub(y.z), y.x.add(y.z), y.x.sub(y.y).sub(y.z)), vec3(0.0));

const karisTone = (c: any) => c.div(float(1.0).add(max(c.r, max(c.g, c.b))));
const karisUntone = (c: any) => c.div(max(float(1.0).sub(max(c.r, max(c.g, c.b))), 1e-4));
const luma = (c: any) => dot(c, vec3(0.299, 0.587, 0.114));

export function createTAAMat(depthTexture: any, U: Record<string, any>) {
  const tDepth = texture(depthTexture);
  const tCurr = refTex2D(U.tCurr);
  const tPrev = refTex2D(U.tPrev);
  const uPx = refU(U.uPx, 'vec2');
  const uSrcPx = refU(U.uSrcPx, 'vec2');
  const uJitter = refU(U.uJitter, 'vec2');
  const uUpscale = refU(U.uUpscale, 'float');
  const uReproj = refU(U.uReproj, 'mat4');
  const uBlend = refU(U.uBlend, 'float');

  const sampleC = (u: any) => max(tCurr.sample(clamp(u, vec2(0.001), vec2(0.999))).level(0.0).rgb, vec3(0.0));

  const frag = Fn(() => {
    const uv = passUV();
    // Phase 2E #1：TAAU 時間性超解析度重建（Lanczos/Catmull-Rom 5 點去抖動銳利重採樣，防光暈鉗制）
    // uv 的 0 在上方，鏡頭的 y 朝上：左右要減、上下要加
    const baseUv = select(uUpscale.greaterThan(0.5), uv.add(uJitter.mul(uSrcPx).mul(vec2(-1.0, 1.0))), uv);
    const cM = sampleC(baseUv).toVar();

    // ── 第一階段：全視角通用方向性亞像素邊緣抗鋸齒（頭盔／座艙／機甲／行星環均吃得到，0 糊化）──
    const stepPx = select(uUpscale.greaterThan(0.5), uSrcPx, uPx);
    const cN = sampleC(baseUv.sub(vec2(0.0, stepPx.y)));
    const cS = sampleC(baseUv.add(vec2(0.0, stepPx.y)));
    const cW = sampleC(baseUv.sub(vec2(stepPx.x, 0.0)));
    const cE = sampleC(baseUv.add(vec2(stepPx.x, 0.0)));
    const cNW = sampleC(baseUv.add(vec2(stepPx.x.negate(), stepPx.y.negate())));
    const cNE = sampleC(baseUv.add(vec2(stepPx.x, stepPx.y.negate())));
    const cSW = sampleC(baseUv.add(vec2(stepPx.x.negate(), stepPx.y)));
    const cSE = sampleC(baseUv.add(vec2(stepPx.x, stepPx.y)));

    If(uUpscale.greaterThan(0.5), () => {
      // 銳利反鋸齒超解析核心（強化細節同時以 3×3 最小/最大防白邊）
      const sharpC = cM.mul(1.36).sub(cN.add(cS).add(cW).add(cE).mul(0.09));
      const mnNB = min(cM, min(min(cN, cS), min(cW, cE)));
      const mxNB = max(cM, max(max(cN, cS), max(cW, cE)));
      cM.assign(clamp(sharpC, mnNB, mxNB));
    });

    const lM = luma(karisTone(cM));
    const lN = luma(karisTone(cN));
    const lS = luma(karisTone(cS));
    const lW = luma(karisTone(cW));
    const lE = luma(karisTone(cE));
    const lNW = luma(karisTone(cNW));
    const lNE = luma(karisTone(cNE));
    const lSW = luma(karisTone(cSW));
    const lSE = luma(karisTone(cSE));

    const lMin = min(lM, min(min(lN, lS), min(lW, lE)));
    const lMax = max(lM, max(max(lN, lS), max(lW, lE)));
    const lRange = lMax.sub(lMin);

    const aa = cM.toVar();
    // 僅對真正高對比幾何階梯邊緣（行星環、船殼輪廓、高樓邊線）做方向性反鋸齒，保護孤立 1-2px 星點、地表細紋與高頻光點絕不被抹軟
    If(lRange.greaterThan(max(float(0.058), lMax.mul(0.145))), () => {
      const maxNB = max(max(lN, lS), max(lW, lE));
      // 孤立亮點保護：若中心像素明顯高於四鄰最高值（典型 1-2px 遠星／高光點），跳過平滑保持 100% 像素級銳度
      const starProtect = float(1.0).sub(smoothstep(0.02, 0.085, lM.sub(maxNB)));
      const edgeH = abs(lNW.add(lNE).sub(lN.mul(2.0)))
        .add(abs(lW.add(lE).sub(lM.mul(2.0))).mul(2.0))
        .add(abs(lSW.add(lSE).sub(lS.mul(2.0))));
      const edgeV = abs(lNW.add(lSW).sub(lW.mul(2.0)))
        .add(abs(lN.add(lS).sub(lM.mul(2.0))).mul(2.0))
        .add(abs(lNE.add(lSE).sub(lE.mul(2.0))));
      const isHoriz = edgeH.greaterThanEqual(edgeV);

      const lPos = select(isHoriz, lS, lE);
      const lNeg = select(isHoriz, lN, lW);
      const gradPos = abs(lPos.sub(lM));
      const gradNeg = abs(lNeg.sub(lM));
      const stepSign = select(gradNeg.greaterThanEqual(gradPos), float(-1.0), float(1.0));

      const dirN = select(isHoriz, vec2(0.0, stepPx.y), vec2(stepPx.x, 0.0)).mul(stepSign);
      const dirT = select(isHoriz, vec2(stepPx.x, 0.0), vec2(0.0, stepPx.y));

      // 拔除原先 0.28 硬底線模糊！僅按真實亞像素階梯偏移（subPix > 0.16）平滑斜邊，細線與紋理 0 糊化
      const lAvg = lN.add(lS).add(lW).add(lE).mul(0.25);
      const subPix = clamp(abs(lAvg.sub(lM)).div(max(lRange, 1e-4)), 0.0, 1.0);
      const subBlend = smoothstep(0.16, 1.0, subPix);
      const subK = subBlend.mul(subBlend).mul(0.62).mul(starProtect);

      const cHalf = sampleC(baseUv.add(dirN.mul(0.5)));
      const cSpanA = sampleC(baseUv.add(dirN.mul(0.5)).add(dirT.mul(1.0)));
      const cSpanB = sampleC(baseUv.add(dirN.mul(0.5)).sub(dirT.mul(1.0)));
      const cEdge = cHalf.mul(0.68).add(cSpanA.add(cSpanB).mul(0.16));
      aa.assign(mix(cM, cEdge, subK));
    });

    const out = aa.toVar();

    // ── 第二階段：保守型時間穩定（防止移動星艦／自轉星球拖影模糊，同時穩住遠方高樓微閃）──
    If(uBlend.greaterThan(0.01), () => {
      const d = tDepth.sample(uv).level(0.0).r;
      const ndc = vec4(uv.x.mul(2.0).sub(1.0), float(1.0).sub(uv.y.mul(2.0)), d, 1.0);
      const prevClip = uReproj.mul(ndc);
      const prevNdc = prevClip.xy.div(max(prevClip.w, 1e-5));
      const prevUv = vec2(prevNdc.x.mul(0.5).add(0.5), float(0.5).sub(prevNdc.y.mul(0.5)));

      const inBounds = prevUv.x
        .greaterThan(0.002)
        .and(prevUv.x.lessThan(0.998))
        .and(prevUv.y.greaterThan(0.002))
        .and(prevUv.y.lessThan(0.998))
        .and(prevClip.w.greaterThan(0.0));

      If(inBounds, () => {
        // 用已讀好的 3×3 鄰域（0 額外貼圖讀取！）建立緊緻 YCoCg 變異盒
        const s0 = rgb2ycocg(karisTone(cM));
        const s1 = rgb2ycocg(karisTone(cN));
        const s2 = rgb2ycocg(karisTone(cS));
        const s3 = rgb2ycocg(karisTone(cW));
        const s4 = rgb2ycocg(karisTone(cE));
        const s5 = rgb2ycocg(karisTone(cNW));
        const s6 = rgb2ycocg(karisTone(cNE));
        const s7 = rgb2ycocg(karisTone(cSW));
        const s8 = rgb2ycocg(karisTone(cSE));

        const m1 = s0.add(s1).add(s2).add(s3).add(s4).add(s5).add(s6).add(s7).add(s8);
        const m2 = s0
          .mul(s0)
          .add(s1.mul(s1))
          .add(s2.mul(s2))
          .add(s3.mul(s3))
          .add(s4.mul(s4))
          .add(s5.mul(s5))
          .add(s6.mul(s6))
          .add(s7.mul(s7))
          .add(s8.mul(s8));
        const mean = m1.div(9.0);
        const std = sqrt(max(m2.div(9.0).sub(mean.mul(mean)), vec3(0.0)));
        const gamma = float(0.75);
        const boxMin = mean.sub(std.mul(gamma));
        const boxMax = mean.add(std.mul(gamma));

        const histRaw = max(tPrev.sample(prevUv).level(0.0).rgb, vec3(0.0));
        const histTone = karisTone(histRaw);
        const currTone = karisTone(aa);
        const histYC = clamp(rgb2ycocg(histTone), boxMin, boxMax);
        const currYC = rgb2ycocg(currTone);

        // 雙重反殘影排斥：只要鏡頭移動快或動態物件（飛船/機甲/自轉地形）亮度變化 > 10%，立刻大幅降權保銳利
        const vel = length(prevUv.sub(uv));
        const lumDiff = abs(luma(histTone).sub(luma(currTone)));
        const motionGuard = smoothstep(0.032, 0.001, vel).mul(smoothstep(0.18, 0.025, lumDiff));
        const alpha = uBlend.mul(motionGuard);
        out.assign(karisUntone(ycocg2rgb(mix(currYC, histYC, alpha))));
      });
    });

    return vec4(out, 1.0);
  });

  return makePassMat(frag(), U);
}
