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

let splitEl: HTMLDivElement | null = null;
function syncSplitUI() {
  const x = aaaU.uSplit.value;
  if (x <= 0.005 || x >= 0.995 || !aaa.on) {
    if (splitEl) splitEl.style.display = 'none';
    return;
  }
  if (!splitEl) {
    const el = document.createElement('div');
    el.id = 'wk-split';
    el.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:9999;font:600 12px/1 system-ui,sans-serif;user-select:none';
    el.innerHTML =
      '<div data-k="h" style="position:absolute;top:0;bottom:0;width:28px;margin-left:-14px;cursor:ew-resize;pointer-events:auto;display:flex;align-items:center;justify-content:center">' +
      '<div style="width:28px;height:28px;border-radius:50%;background:rgba(12,24,38,.85);border:1.5px solid #8ceaff;color:#dff8ff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 12px rgba(90,220,255,.6)">&lt;&gt;</div></div>' +
      '<div style="position:fixed;bottom:14px;left:14px;padding:6px 10px;border-radius:999px;background:rgba(10,14,22,.78);color:#cfd8e3;border:1px solid rgba(255,255,255,.18)">原版 1:1 WebGPU</div>' +
      '<div style="position:fixed;bottom:14px;right:14px;padding:6px 10px;border-radius:999px;background:rgba(10,24,38,.82);color:#9ef0ff;border:1px solid rgba(110,230,255,.45)">AAA 極致 WebGPU（按 \\ 切換）</div>';
    document.body.appendChild(el);
    const handle = el.querySelector('[data-k="h"]') as HTMLDivElement;
    let drag = false;
    const move = (cx: number) => {
      aaa.setSplit(Math.max(0.05, Math.min(0.95, cx / Math.max(1, innerWidth))));
    };
    handle.onpointerdown = e => {
      drag = true;
      handle.setPointerCapture(e.pointerId);
      e.stopPropagation();
    };
    handle.onpointermove = e => {
      if (drag) {
        move(e.clientX);
        e.stopPropagation();
      }
    };
    handle.onpointerup = e => {
      drag = false;
      e.stopPropagation();
    };
    splitEl = el;
  }
  splitEl.style.display = 'block';
  const handle = splitEl.querySelector('[data-k="h"]') as HTMLDivElement;
  handle.style.left = `${(x * 100).toFixed(2)}%`;
}

export const aaa = {
  u: aaaU,
  isWebGPU: false,
  get on(): boolean {
    return aaaU.uAAA.value > 0.5;
  },
  set(on: boolean) {
    aaaU.uAAA.value = on ? 1 : 0;
    syncSplitUI();
  },
  setSplit(x: number) {
    aaaU.uSplit.value = Math.max(0, Math.min(1, x));
    syncSplitUI();
  },
  toggleSplit() {
    this.setSplit(aaaU.uSplit.value > 0.01 ? 0 : 0.5);
  },
  init(renderer: any) {
    this.isWebGPU = !!renderer?.backend?.isWebGPUBackend;
    const enable = forceLegacy ? false : forceAAA ? true : this.isWebGPU;
    aaaU.uAAA.value = enable ? 1 : 0;
    if (initCompare && enable) aaaU.uSplit.value = 0.5;
    syncSplitUI();
    addEventListener('keydown', e => {
      if (e.code === 'Backslash' && !e.repeat && this.on) this.toggleSplit();
    });
  },
};
