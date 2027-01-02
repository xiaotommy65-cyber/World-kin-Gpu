/* ───────────── 武器造型共用 ─────────────
   一把武器要給的欄位，與好幾把都用到的輪廓。 */
import type * as THREE from '../three';
import { type armoryKit, armoryPi } from '../solid';

export interface WeaponModel {
  /** 發光體：[位置, 顏色, 位置, 顏色]，照亮周圍零件 */
  light: number[][];
  /** 縮圖角度 [偏航, 俯仰, 側傾] */
  view: number[];
  /** 細長武器略放大，在圓窗裡份量才相當；預設 1 */
  size?: number;
  /** 靜止偏航；切割環要轉開，不然只看得到側面 */
  turn?: number;
  /** 結霜：交給材質的四個數 */
  frost?: number[];
  /** 發光倍率隨時間變化 */
  glow(t: number): number;
  /** 會動的圖層：名稱對應 build 裡的 k.on() */
  move?: Record<string, (m: THREE.Mesh, t: number) => void>;
  build(k: armoryKit): void;
}

// 球
export function armoryBall(r: number, n = 14) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = armoryPi * (1 - i / n);
    return [Math.cos(a) * r, i === 0 || i === n ? 0 : Math.sin(a) * r];
  });
}
// 尾焰
export function armoryFlame(k: armoryKit, x: number, r: number, l: number, m = 'CYAN') {
  const w = k.w;
  k.mat(m, 4);
  const o = k.o,
    s = o.n * 3;
  k.rev(
    [
      [x - l, 0.001],
      [x - l * 0.7, r * 0.45],
      [x - l * 0.35, r * 0.85],
      [x, r],
    ],
    { s: 18, b: 0, sm: -1 },
  );
  for (let i = s; i < o.n * 3; i += 3) o.L[i + 2] = 1 - o.L[i] / l;
  k.w = w;
}
