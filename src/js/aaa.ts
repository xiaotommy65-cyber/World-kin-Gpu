/* ───────────── AAA 次世代 WebGPU 渲染管線開關與共用 Uniforms ─────────────
   WebGPU 後端預設啟用 AAA 管線（網址加 ?legacy=1 可即時切回 1:1 原版）；
   WebGL2 降級後端預設維持 1:1 原版（確保舊裝置流暢與零迴歸，網址加 ?aaa=1 可強制測試）。 */
import * as THREE from './three';
import { Q } from './core';

export const aaaU = {
  /** 1 = 啟用 AAA 次世代光影；0 = 1:1 原版（可於執行期即時切換，供前後對比與分割拉桿使用） */
  uAAA: { value: 0 },
  /** 256×128 HalfFloat 等距圓柱動態太空 HDRI/IBL 貼圖（含多階 Mipmap） */
  tIBL: { value: null as THREE.Texture | null },
  /** 1 = 動態 IBL 探針已就緒 */
  uIBL: { value: 0 },
  /** 即時分割對比位置（0 = 關閉分割；0.01~0.99 = 左側原版 / 右側 AAA） */
  uSplit: { value: 0 },
};

const forceLegacy = Q.get('legacy') === '1';
const forceAAA = Q.get('aaa') === '1';
const initCompare = Q.get('compare') === '1';

export const aaa = {
  u: aaaU,
  isWebGPU: false,
  get on(): boolean {
    return aaaU.uAAA.value > 0.5;
  },
  set(on: boolean) {
    aaaU.uAAA.value = on ? 1 : 0;
  },
  setSplit(x: number) {
    aaaU.uSplit.value = Math.max(0, Math.min(1, x));
  },
  init(renderer: any) {
    this.isWebGPU = !!renderer?.backend?.isWebGPUBackend;
    const enable = forceLegacy ? false : forceAAA ? true : this.isWebGPU;
    aaaU.uAAA.value = enable ? 1 : 0;
    if (initCompare && enable) aaaU.uSplit.value = 0.5;
  },
};
