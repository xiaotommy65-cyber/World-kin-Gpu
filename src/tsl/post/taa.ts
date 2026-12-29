/* ───────────── 時間抗鋸齒 TAA（8 點 Halton 亞像素抖動＋深度動態向量重投影＋YCoCg 3×3 變異鉗制, A4） ─────────────
   徹底消除都市星 20 萬棟摩天樓窗格、46 骨機甲金屬細邊與行星環細紋的閃爍鋸齒，
   以單取樣主緩衝取代高頻寬 MSAA，將 GPU 預算釋放給 GTAO、體積光柱與變形耀斑。 */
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

/** 8 點低差異 Halton(2, 3) 亞像素抖動序列（[-0.5, +0.5] 像素偏移） */
export const HALTON_8: [number, number][] = [
  [0.0, -0.166667],
  [-0.25, 0.166667],
  [0.25, -0.388889],
  [-0.375, -0.055556],
  [0.125, 0.277778],
  [-0.125, -0.277778],
  [0.375, 0.055556],
  [-0.4375, 0.388889],
];

const rgb2ycocg = (c: any) =>
  vec3(
    c.r.mul(0.25).add(c.g.mul(0.5)).add(c.b.mul(0.25)),
    c.r.mul(0.5).sub(c.b.mul(0.5)),
    c.r.mul(-0.25).add(c.g.mul(0.5)).sub(c.b.mul(0.25)),
  );

const ycocg2rgb = (y: any) =>
  max(vec3(y.x.add(y.y).sub(y.z), y.x.add(y.z), y.x.sub(y.y).sub(y.z)), vec3(0.0));

/** Karis 亮度壓縮／還原：避免高能爆炸火球與恆星在時間混合時產生螢火蟲噪點 */
const karisTone = (c: any) => c.div(float(1.0).add(max(c.r, max(c.g, c.b))));
const karisUntone = (c: any) => c.div(max(float(1.0).sub(max(c.r, max(c.g, c.b))), 1e-4));

export function createTAAMat(depthTexture: any, U: Record<string, any>) {
  const tDepth = texture(depthTexture);
  const tCurr = refTex2D(U.tCurr);
  const tPrev = refTex2D(U.tPrev);
  const uPx = refU(U.uPx, 'vec2');
  const uReproj = refU(U.uReproj, 'mat4'); // prevProjView * invCurrProjView
  const uBlend = refU(U.uBlend, 'float'); // 0 = 重置歷史（首幀／換幕）；~0.88 = 穩定時間累積

  const frag = Fn(() => {
    const uv = passUV(); // 頂起 RT UV (y=0 頂, y=1 底)
    const curr = max(tCurr.sample(uv).level(0.0).rgb, vec3(0.0));
    const out = curr.toVar();

    If(uBlend.greaterThan(0.01), () => {
      // 1. 讀主場景深度，還原 WebGPU NDC（x,y ∈ [-1,1], z ∈ [0,1]）並重投影至上一幀螢幕座標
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
        // 2. 在 YCoCg（經 Karis 亮度壓縮）計算 3×3 鄰域均值與標準差盒（Variance Clipping）
        const m1 = vec3(0.0).toVar();
        const m2 = vec3(0.0).toVar();
        for (let y = -1; y <= 1; y++) {
          for (let x = -1; x <= 1; x++) {
            const s = max(tCurr.sample(clamp(uv.add(vec2(x, y).mul(uPx)), vec2(0.001), vec2(0.999))).level(0.0).rgb, vec3(0.0));
            const yc = rgb2ycocg(karisTone(s));
            m1.addAssign(yc);
            m2.addAssign(yc.mul(yc));
          }
        }
        const mean = m1.div(9.0);
        const std = sqrt(max(m2.div(9.0).sub(mean.mul(mean)), vec3(0.0)));
        const gamma = float(1.18);
        const boxMin = mean.sub(std.mul(gamma));
        const boxMax = mean.add(std.mul(gamma));

        // 3. 將上一幀歷史像素鉗制在鄰域變異盒內，完全杜絕移動物體與爆炸殘影
        const histRaw = max(tPrev.sample(prevUv).level(0.0).rgb, vec3(0.0));
        const histYC = clamp(rgb2ycocg(karisTone(histRaw)), boxMin, boxMax);
        const currYC = rgb2ycocg(karisTone(curr));

        // 快速鏡頭旋轉時自動微降歷史權重保持畫面俐落
        const vel = length(prevUv.sub(uv));
        const alpha = uBlend.mul(smoothstep(0.06, 0.002, vel));
        const resolvedYC = mix(currYC, histYC, alpha);
        out.assign(karisUntone(ycocg2rgb(resolvedYC)));
      });
    }).Else(() => {
      // 首幀或換幕瞬間（無歷史幀）：套用輕量亮度導向亞像素抗鋸齒，消除單幀無 MSAA 的細線鋸齒
      const lC = dot(curr, vec3(0.299, 0.587, 0.114));
      const cN = max(tCurr.sample(clamp(uv.sub(vec2(0.0, uPx.y)), vec2(0.001), vec2(0.999))).level(0.0).rgb, vec3(0.0));
      const cS = max(tCurr.sample(clamp(uv.add(vec2(0.0, uPx.y)), vec2(0.001), vec2(0.999))).level(0.0).rgb, vec3(0.0));
      const cW = max(tCurr.sample(clamp(uv.sub(vec2(uPx.x, 0.0)), vec2(0.001), vec2(0.999))).level(0.0).rgb, vec3(0.0));
      const cE = max(tCurr.sample(clamp(uv.add(vec2(uPx.x, 0.0)), vec2(0.001), vec2(0.999))).level(0.0).rgb, vec3(0.0));
      const lN = dot(cN, vec3(0.299, 0.587, 0.114));
      const lS = dot(cS, vec3(0.299, 0.587, 0.114));
      const lW = dot(cW, vec3(0.299, 0.587, 0.114));
      const lE = dot(cE, vec3(0.299, 0.587, 0.114));
      const lMin = min(lC, min(min(lN, lS), min(lW, lE)));
      const lMax = max(lC, max(max(lN, lS), max(lW, lE)));
      const contrast = lMax.sub(lMin);
      const isHoriz = abs(lN.add(lS).sub(lC.mul(2.0))).greaterThanEqual(abs(lW.add(lE).sub(lC.mul(2.0))));
      const blendCol = select(isHoriz, cN.add(cS).mul(0.5), cW.add(cE).mul(0.5));
      const edgeW = smoothstep(0.08, 0.35, contrast.div(lMax.add(0.15))).mul(0.32);
      out.assign(mix(curr, blendCol, edgeW));
    });

    return vec4(out, 1.0);
  });

  return makePassMat(frag(), U);
}
