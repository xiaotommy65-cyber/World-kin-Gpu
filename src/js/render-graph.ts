/* ───────────── 輕量 RenderGraph 管線註冊表與 Pass 耗時探針（Phase 2A） ─────────────
   統一管理 WebGPU AAA 後製 Pass 的生命週期、尺寸縮放、階段執行（主世界深度階段 pre_overlay vs 座艙覆蓋後 post_overlay）
   與即時 EMA 耗時統計（stats 是程式送出指令的時間，gpu 才是顯示卡真的花的時間），避免 render.ts 膨脹並確保主世界深度緩衝不被座艙 clearDepth() 汙染。 */
import { Q } from './core';

export type RenderStage = 'pre_overlay' | 'post_overlay';

export interface RenderPassContext {
  scene: any;
  cam: any;
  activeCam: any;
  rd: number;
  width: number;
  height: number;
  fullWidth: number;
  fullHeight: number;
  rtD: any;
  depthTexture: any;
  /** 當前最新顏色輸出緩衝（會隨 TAA 等 Pass 推進） */
  colorRT: any;
  compUniforms: Record<string, { value: any }>;
  overK: number;
  /** 貼近地表的程度：1 在低空，0 在軌道以外（近景效果整道跳過） */
  near: number;
  fresh: boolean;
  currVP: any;
  invCurrVP: any;
  prevVP: any;
  reprojM: any;
}

export interface RenderPass {
  name: string;
  stage: RenderStage;
  enabled(ctx: RenderPassContext): boolean;
  resize?(w: number, h: number, fullW?: number, fullH?: number): void;
  run(ctx: RenderPassContext): void;
  off?(ctx: RenderPassContext): void;
}

const showProf = Q.get('prof') === '1';

export class RenderGraph {
  private passes: RenderPass[] = [];
  get all(): readonly RenderPass[] {
    return this.passes;
  }
  private w = 4;
  private h = 4;
  private fullW = 4;
  private fullH = 4;
  private hudEl: HTMLDivElement | null = null;
  private frameAcc = 0;
  readonly stats: Record<string, number> = {};
  /** 各段實際花的顯示卡時間（毫秒，gpu.mark 填的） */
  readonly gpu: Record<string, number> = {};
  /** 每道開始前報上名字，計時用 */
  mark: (name: string) => void = () => {};
  gpuMs = -1;
  cpuMs = 0;
  readonly wantProf = showProf;

  add(pass: RenderPass) {
    this.passes.push(pass);
    pass.resize?.(this.w, this.h);
    return this;
  }

  resize(w: number, h: number, fullW = w, fullH = h) {
    this.w = w;
    this.h = h;
    this.fullW = fullW;
    this.fullH = fullH;
    for (const p of this.passes) p.resize?.(w, h, fullW, fullH);
  }

  runStage(stage: RenderStage, ctx: RenderPassContext, active: boolean) {
    for (const p of this.passes) {
      if (p.stage !== stage) continue;
      if (!active || !p.enabled(ctx)) {
        p.off?.(ctx);
        this.stats[p.name] = 0;
        continue;
      }
      const t0 = performance.now();
      this.mark(p.name);
      p.run(ctx);
      const ms = performance.now() - t0;
      const prev = this.stats[p.name] || ms;
      this.stats[p.name] = prev * 0.9 + ms * 0.1;
    }
  }

  disableAll(ctx: RenderPassContext) {
    for (const p of this.passes) {
      p.off?.(ctx);
      this.stats[p.name] = 0;
    }
  }

  /** 若網址帶 ?prof=1，於左下顯示各 Pass 即時 GPU/CPU 耗時與 Compute 狀態 */
  tickHUD(tier: string, isWebGPU: boolean, extraLine = '') {
    if (!showProf) return;
    if (++this.frameAcc < 10) return;
    this.frameAcc = 0;
    if (!this.hudEl) {
      const el = document.createElement('div');
      el.id = 'wk-prof';
      // 置於左下偏上位置，避開左上圓形完整度儀錶與右下離軌／星圖按鈕
      el.style.cssText =
        'position:fixed;left:12px;bottom:88px;z-index:9998;pointer-events:none;padding:6px 9px;border-radius:6px;' +
        'background:rgba(6,12,20,.78);color:#b8e8ff;border:1px solid rgba(120,210,255,.28);' +
        'font:500 11px/1.45 ui-monospace,Consolas,monospace;white-space:pre';
      document.body.appendChild(el);
      this.hudEl = el;
    }
    const gpuStr = this.gpuMs >= 0 ? ` | GPU:${this.gpuMs.toFixed(2)}ms` : '';
    const cpuStr = this.cpuMs > 0 ? ` | CPU:${this.cpuMs.toFixed(2)}ms` : '';
    const scPct = this.fullW > 0 ? Math.round((this.w / this.fullW) * 100) : 100;
    const resStr =
      scPct < 99 ? `${this.w}x${this.h}->${this.fullW}x${this.fullH} (TAAU ${scPct}%)` : `${this.w}x${this.h}`;
    const lines = [`${isWebGPU ? 'WebGPU' : 'WebGL2'} | tier:${tier} | ${resStr}${gpuStr}${cpuStr}`];
    if (extraLine) lines.push(extraLine);
    for (const p of this.passes) {
      const ms = this.stats[p.name] || 0;
      lines.push(
        `${p.stage === 'pre_overlay' ? 'W' : 'P'} ${p.name.padEnd(10)} ${ms > 0 ? ms.toFixed(2) + 'ms' : 'off'}`,
      );
    }
    const G = Object.entries(this.gpu).sort((a, b) => b[1] - a[1]);
    if (G.length) lines.push('GPU ms', ...G.map(([n, v]) => `  ${v.toFixed(2).padStart(6)}  ${n}`));
    this.hudEl.textContent = lines.join('\n');
  }
}
