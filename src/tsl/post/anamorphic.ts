/* ───────────── 電影級水平變形寬銀幕耀斑（Anamorphic Horizontal Streak Bloom, A4） ─────────────
   雙 Pass 四分之一解析度寬域水平拉伸：針對高能 HDR 光源（長槍蓄力、反物質內爆、爆炸火球、
   恆星日冕、引擎噴口與銳利金屬反光）產生經典科幻電影鏡頭的冷藍核心＋暖金外緣橫向光絲。 */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refTex2D, refU } from '../helpers';

const { Fn, float, vec2, vec3, vec4, max, min, clamp, smoothstep, mix } = TSL as any;

/** Pass 1：高能 HDR 篩選＋中寬度 11 點水平拉伸 */
export function createAnamorphicPass1Mat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uPx = refU(U.uPx, 'vec2'); // 四分之一解析度步距
  const uThresh = refU(U.uThresh, 'float');

  const WEIGHTS = [0.22, 0.19, 0.145, 0.1, 0.062, 0.032];

  const frag = Fn(() => {
    const uv = passUV();
    const acc = vec3(0.0).toVar();

    for (let i = -5; i <= 5; i++) {
      const w = WEIGHTS[Math.abs(i)];
      const su = clamp(uv.add(vec2(uPx.x.mul(i * 2.2), 0.0)), vec2(0.001), vec2(0.999));
      const c = max(t.sample(su).level(0.0).rgb, vec3(0.0));
      const lum = max(c.r, max(c.g, c.b));
      // 僅對超高能量 HDR（恆星、武器蓄力、爆炸、金屬強高光）觸發變形光絲，絕不弄糊一般地形
      const mask = smoothstep(uThresh, uThresh.mul(2.1), lum);
      acc.addAssign(min(c.mul(mask), vec3(10.0)).mul(w));
    }

    return vec4(acc, 1.0);
  });

  return makePassMat(frag(), U);
}

/** Pass 2：極寬 13 點水平光絲展寬＋電影冷藍/暖金鏡片鍍膜染色 */
export function createAnamorphicPass2Mat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uPx = refU(U.uPx, 'vec2');

  const WEIGHTS = [0.16, 0.148, 0.128, 0.102, 0.075, 0.05, 0.028];

  const frag = Fn(() => {
    const uv = passUV();
    const acc = vec3(0.0).toVar();

    for (let i = -6; i <= 6; i++) {
      const ai = Math.abs(i);
      const w = WEIGHTS[ai];
      const su = clamp(uv.add(vec2(uPx.x.mul(i * 5.2), 0.0)), vec2(0.001), vec2(0.999));
      const s = t.sample(su).level(0.0).rgb;
      // 經典電影變形鏡頭特性：靠近中心保留光源原色＋微暖金，越向左右兩翼延伸越偏向冷電藍光絲
      const wing = ai / 6.0;
      const lensTint = mix(vec3(1.06, 0.98, 1.08), vec3(0.36, 0.72, 1.55), float(wing * 0.75));
      acc.addAssign(s.mul(lensTint).mul(w));
    }

    return vec4(acc, 1.0);
  });

  return makePassMat(frag(), U);
}
