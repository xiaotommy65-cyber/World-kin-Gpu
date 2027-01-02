/* ───────────── 電影級水平變形寬銀幕耀斑（Anamorphic Horizontal Streak Bloom, 能量歸一化無過曝版） ─────────────
   雙 Pass 四分之一解析度水平拉伸：權重嚴格歸一化（sum = 1.0，零能量放大），
   高門檻（uThresh = 2.65）僅對真正極端 HDR 光核（太陽本體、軌道光矛核心、重武器爆發、高塔航空警戒燈）
   拉出銳利克制的科幻電影冷青／暖金細光絲，絕不讓正常行星邊緣或夜面艦體環泛白糊成一片。 */
import * as TSL from 'three/tsl';
import { SLIM } from '../../js/aaa';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';

const { Fn, float, vec2, vec3, vec4, max, min, clamp, smoothstep, mix } = TSL as any;

/** Pass 1：超高能 HDR 篩選＋歸一化 11 點水平拉伸（總權重 = 1.0） */
export function createAnamorphicPass1Mat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uPx = refU(U.uPx, 'vec2');
  const uThresh = refU(U.uThresh, 'float');

  const WEIGHTS = [0.2, 0.16, 0.11, 0.068, 0.038, 0.024];

  const frag = Fn(() => {
    const uv = passUV();
    const acc = vec3(0.0).toVar();

    for (let i = -5; i <= 5; i++) {
      const w = WEIGHTS[Math.abs(i)];
      const su = clamp(uv.add(vec2(uPx.x.mul(i * 1.8), 0.0)), vec2(0.001), vec2(0.999));
      const raw = max(t.sample(su).level(0.0).rgb, vec3(0.0)).toVar();
      // 手機讀的是光暈那張，亮部壓過（見 createBloomDownMat），先還原
      const c = SLIM ? raw.div(max(vec3(1.0).sub(raw.mul(0.22)), vec3(0.05))) : raw;
      const lum = max(c.r, max(c.g, c.b));
      // 嚴格高門檻：一般行星晨昏弧、雲層與艦身自發光不觸發糊霧，僅極高能核心拉出細銳光絲
      const mask = smoothstep(uThresh, uThresh.mul(1.85), lum);
      const excess = max(c.sub(uThresh.mul(0.55)), vec3(0.0));
      acc.addAssign(min(excess.mul(mask), vec3(4.2)).mul(w));
    }

    return vec4(acc, 1.0);
  });

  return makePassMat(frag(), U);
}

/** Pass 2：歸一化 13 點水平細光絲展寬＋克制冷青鍍膜色散（總權重 = 1.0） */
export function createAnamorphicPass2Mat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uPx = refU(U.uPx, 'vec2');

  const WEIGHTS = [0.18, 0.145, 0.105, 0.072, 0.046, 0.027, 0.015];

  const frag = Fn(() => {
    const uv = passUV();
    const acc = vec3(0.0).toVar();

    for (let i = -6; i <= 6; i++) {
      const ai = Math.abs(i);
      const w = WEIGHTS[ai];
      const su = clamp(uv.add(vec2(uPx.x.mul(i * 3.8), 0.0)), vec2(0.001), vec2(0.999));
      const s = t.sample(su).level(0.0).rgb;
      const wing = ai / 6.0;
      const lensTint = mix(vec3(1.0, 0.96, 1.04), vec3(0.42, 0.78, 1.32), float(wing * 0.72));
      acc.addAssign(s.mul(lensTint).mul(w));
    }

    return vec4(acc, 1.0);
  });

  return makePassMat(frag(), U);
}
