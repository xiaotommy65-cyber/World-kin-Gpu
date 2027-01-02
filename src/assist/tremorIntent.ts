/* ───────────── 頻域震顫與微意圖分離器（純邏輯，零瀏覽器／Three.js 依賴） ─────────────
   目的：打破傳統低通濾波「抑振就發黏、靈敏就狂抖」的兩難。
   方法：
   1. 使用輕量 Goertzel 演算法在滑動視窗內即時掃描生理震顫頻帶（4 / 6 / 8 / 10 / 12 Hz），
      涵蓋帕金森靜止性震顫（4–6 Hz）與動作性／原發性震顫（6–12 Hz）。
   2. 同時量測視窗前後半段的低頻淨位移（主動微意圖推力 Intent Energy）。
   3. 當高頻往復能量主導且淨位移極低時，判定為 TREMOR_SUPPRESSED 並收緊局部阻尼（最低 0.34x）；
      當單向低頻位移突破震顫包絡時，判定為 VOLUNTARY_INTENT 並釋放響應度（最高 1.25x）。
*/

import { getSharedWasmDspKernel } from './wasmKernel';

export type TremorIntentClass =
  | 'QUIET'
  | 'TREMOR_SUPPRESSED'
  | 'VOLUNTARY_INTENT'
  | 'MIXED';

export interface TremorIntentConfig {
  /** 滑動視窗樣本數（預設 30 幀，在 60Hz 為 0.5 秒、30Hz 為 1.0 秒） */
  windowSize: number;
  /** 掃描之生理震顫頻率點（Hz） */
  scanFreqsHz: readonly number[];
  /** 觸發震顫判定的最低震顫幅度（正規化座標 RMS 等效值） */
  minTremorAmp: number;
  /** 觸發主動微意圖判定的最低淨位移幅度（正規化座標） */
  minIntentDisplacement: number;
  /** 純震顫狀態下對 minCutoff 的最小縮放倍率（越小越穩） */
  minDampingScale: number;
  /** 明確主動位移狀態下對 minCutoff 的最大釋放倍率（越大越跟手） */
  maxDampingScale: number;
}

export interface TremorIntentMetrics {
  /** 4–12Hz 震顫頻帶估算振幅（正規化座標） */
  tremorAmplitude: number;
  /** 偵測到的主導震顫頻率（Hz；若平靜則為 0） */
  dominantFreqHz: number;
  /** 視窗內低頻單向淨位移強度（正規化座標） */
  intentDisplacement: number;
  /** 震顫占比 0..1（1 表示純震顫底噪，0 表示純靜止或純主動推力） */
  tremorRatio: number;
  /** 動態濾波阻尼倍率（套用於 One-Euro minCutoff） */
  dampingScale: number;
  /** 語意狀態分類 */
  classification: TremorIntentClass;
  /** 基頻／（基頻＋二次諧波）能量比 0..1（純生理震顫趨近 1，快速點按寬頻脈衝偏低） */
  harmonicPurity?: number;
}

export const DEFAULT_TREMOR_INTENT_CONFIG: TremorIntentConfig = {
  windowSize: 48,
  scanFreqsHz: [4, 6, 8, 10, 12],
  minTremorAmp: 0.018,
  minIntentDisplacement: 0.032,
  minDampingScale: 0.32,
  maxDampingScale: 1.45,
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * 單頻點 Goertzel 振幅估算（回傳去均值訊號在 targetFreqHz 處之單邊等效正弦振幅）
 * 優先透過預編譯原生 WebAssembly 微核心（預快取 Hann 窗，零迴圈三角函式）執行，
 * 不支援 WASM 時自動退回純 JS O(N) 實作。
 */
export function goertzelAmplitude(
  samples: ArrayLike<number>,
  sampleRateHz: number,
  targetFreqHz: number,
  sampleCount?: number,
): number {
  const n = sampleCount === undefined ? samples.length : Math.min(sampleCount, samples.length);
  if (n < 6 || sampleRateHz <= 0 || targetFreqHz <= 0 || targetFreqHz >= sampleRateHz * 0.48) {
    return 0;
  }

  const kernel = getSharedWasmDspKernel();
  if (kernel.isActive() && n <= 512) {
    return kernel.goertzelAmplitude(samples, sampleRateHz, targetFreqHz, n);
  }

  // 去除直流分量（DC offset），避免穩定偏移污染震顫頻帶能量
  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i] ?? 0;
  mean /= n;

  const omega = (2 * Math.PI * targetFreqHz) / sampleRateHz;
  const coeff = 2 * Math.cos(omega);
  let sPrev = 0;
  let sPrev2 = 0;

  // 套用簡易 Hann 窗抑制頻譜洩漏
  const invNMinus1 = 1 / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const w = 0.5 * (1 - Math.cos(2 * Math.PI * i * invNMinus1));
    const centered = ((samples[i] ?? mean) - mean) * w;
    const s = centered + coeff * sPrev - sPrev2;
    sPrev2 = sPrev;
    sPrev = s;
  }

  const power = sPrev2 * sPrev2 + sPrev * sPrev - coeff * sPrev * sPrev2;
  if (power <= 0) return 0;
  // Hann 窗的相干增益為 0.5，單邊正弦振幅換算係數為 4 / N
  return (4 * Math.sqrt(power)) / n;
}

export class TremorIntentSeparator {
  readonly config: TremorIntentConfig;
  private readonly capacity: number;
  private readonly ringX: Float64Array;
  private readonly ringY: Float64Array;
  private readonly ringT: Float64Array;
  private readonly chronX: Float64Array;
  private readonly chronY: Float64Array;
  private readonly bankAmpsX = new Float64Array(64);
  private readonly bankAmpsY = new Float64Array(64);
  private head = 0;
  private count = 0;
  private lastT = -Infinity;
  private smoothedScale = 1.0;
  private lastMetrics: TremorIntentMetrics = {
    tremorAmplitude: 0,
    dominantFreqHz: 0,
    intentDisplacement: 0,
    tremorRatio: 0,
    dampingScale: 1.0,
    classification: 'QUIET',
    harmonicPurity: 1.0,
  };

  constructor(config?: Partial<TremorIntentConfig>) {
    this.config = { ...DEFAULT_TREMOR_INTENT_CONFIG, ...config };
    this.capacity = Math.max(12, Math.min(512, Math.floor(this.config.windowSize)));
    this.ringX = new Float64Array(this.capacity);
    this.ringY = new Float64Array(this.capacity);
    this.ringT = new Float64Array(this.capacity);
    this.chronX = new Float64Array(this.capacity);
    this.chronY = new Float64Array(this.capacity);
  }

  reset(): void {
    this.ringX.fill(0);
    this.ringY.fill(0);
    this.ringT.fill(0);
    this.chronX.fill(0);
    this.chronY.fill(0);
    this.head = 0;
    this.count = 0;
    this.lastT = -Infinity;
    this.smoothedScale = 1.0;
    this.lastMetrics = {
      tremorAmplitude: 0,
      dominantFreqHz: 0,
      intentDisplacement: 0,
      tremorRatio: 0,
      dampingScale: 1.0,
      classification: 'QUIET',
      harmonicPurity: 1.0,
    };
  }

  getMetrics(): TremorIntentMetrics {
    return this.lastMetrics;
  }

  /** 輸入每幀正規化前原始座標（rawAimX, rawAimY）與時間戳（秒），零 GC 環形寫入 */
  step(rawAimX: number, rawAimY: number, t: number): TremorIntentMetrics {
    if (!Number.isFinite(rawAimX) || !Number.isFinite(rawAimY) || !Number.isFinite(t)) {
      return this.lastMetrics;
    }
    if (this.count > 0 && t <= this.lastT) {
      return this.lastMetrics;
    }

    const cap = this.capacity;
    this.ringX[this.head] = rawAimX;
    this.ringY[this.head] = rawAimY;
    this.ringT[this.head] = t;
    this.head = (this.head + 1) % cap;
    if (this.count < cap) {
      this.count += 1;
    }
    this.lastT = t;

    const n = this.count;
    if (n < 10) {
      return this.lastMetrics;
    }

    const startIdx = n < cap ? 0 : this.head;
    const tStart = this.ringT[startIdx]!;
    const tEnd = this.ringT[(startIdx + n - 1) % cap]!;
    const spanSec = tEnd - tStart;
    if (spanSec <= 1e-3) {
      return this.lastMetrics;
    }
    const fs = clamp((n - 1) / spanSec, 10, 120);

    // 展開至預配置連續視窗（零配置）；低頻淨位移以最近 20 幀子窗估計，避免長視窗在移動剛結束時拖慢持穩抑振恢復
    const intentSpan = Math.min(n, 20);
    const intentStart = n - intentSpan;
    const intentHalf = Math.floor(intentSpan / 2);
    let x1 = 0;
    let y1 = 0;
    let x2 = 0;
    let y2 = 0;
    for (let i = 0; i < n; i += 1) {
      const idx = (startIdx + i) % cap;
      const vx = this.ringX[idx]!;
      const vy = this.ringY[idx]!;
      this.chronX[i] = vx;
      this.chronY[i] = vy;
      if (i >= intentStart) {
        if (i - intentStart < intentHalf) {
          x1 += vx;
          y1 += vy;
        } else {
          x2 += vx;
          y2 += vy;
        }
      }
    }

    // 1. 融合批次原生 WASM Goertzel 掃描（單次跨界計算全震顫頻帶，零堆積配置）
    let peakAmp = 0;
    let dominantFreqHz = 0;
    const freqs = this.config.scanFreqsHz;
    const kernel = getSharedWasmDspKernel();
    if (kernel.isActive() && n <= 512 && freqs.length <= 64) {
      kernel.goertzelAmplitudeBank(this.chronX, fs, freqs, this.bankAmpsX, n);
      kernel.goertzelAmplitudeBank(this.chronY, fs, freqs, this.bankAmpsY, n);
      for (let i = 0; i < freqs.length; i += 1) {
        const freq = freqs[i] ?? 0;
        if (freq >= fs * 0.45) continue;
        const ax = this.bankAmpsX[i] ?? 0;
        const ay = this.bankAmpsY[i] ?? 0;
        const amp = Math.hypot(ax, ay);
        if (amp > peakAmp) {
          peakAmp = amp;
          dominantFreqHz = freq;
        }
      }
    } else {
      for (const freq of freqs) {
        if (freq >= fs * 0.45) continue;
        const ax = goertzelAmplitude(this.chronX, fs, freq, n);
        const ay = goertzelAmplitude(this.chronY, fs, freq, n);
        const amp = Math.hypot(ax, ay);
        if (amp > peakAmp) {
          peakAmp = amp;
          dominantFreqHz = freq;
        }
      }
    }

    // 1b. 基頻／二次諧波能量比判別：生理震顫能量高度集中於基頻 f0，快速點按／脈衝則寬頻外洩至 2·f0
    let harmonicPurity = 1.0;
    if (peakAmp >= this.config.minTremorAmp && dominantFreqHz > 0 && dominantFreqHz * 2 < fs * 0.45) {
      const h2Freq = dominantFreqHz * 2;
      const h2x = goertzelAmplitude(this.chronX, fs, h2Freq, n);
      const h2y = goertzelAmplitude(this.chronY, fs, h2Freq, n);
      const h2Amp = Math.hypot(h2x, h2y);
      const f0Energy = peakAmp * peakAmp;
      const h2Energy = h2Amp * h2Amp;
      harmonicPurity = f0Energy / (f0Energy + h2Energy + 1e-12);
    }
    const harmonicFactor = clamp((harmonicPurity - 0.50) / 0.25, 0.2, 1.0);
    const effectiveTremorAmp = peakAmp * harmonicFactor;

    // 2. 低頻主動微意圖估計：比較最近子窗前半平均與後半平均的淨位移（對零均值往復震顫高度免疫）
    const c1 = Math.max(1, intentHalf);
    const c2 = Math.max(1, intentSpan - intentHalf);
    const intentDisplacement = Math.hypot(x2 / c2 - x1 / c1, y2 / c2 - y1 / c1);

    // 3. 震顫 vs. 意圖分類與平滑阻尼倍率計算
    const hasTremor = effectiveTremorAmp >= this.config.minTremorAmp;
    const hasIntent = intentDisplacement >= this.config.minIntentDisplacement;

    // 正規化能量比：震顫分量越大越靠近 1，單向推力越大越靠近 0
    const tremorEnergy = hasTremor ? effectiveTremorAmp : 0;
    const intentEnergy = intentDisplacement * 0.85;
    const denom = tremorEnergy + intentEnergy + 1e-6;
    const tremorRatio = hasTremor ? clamp(tremorEnergy / denom, 0, 1) : 0;

    let classification: TremorIntentClass = 'QUIET';
    let targetScale = 1.0;

    if (!hasTremor && !hasIntent) {
      classification = 'QUIET';
      targetScale = 0.92;
    } else if (hasTremor && tremorRatio >= 0.62) {
      classification = 'TREMOR_SUPPRESSED';
      // 震顫占比越高，阻尼收得越緊（朝 minDampingScale 靠攏）
      const strength = clamp((tremorRatio - 0.5) / 0.5, 0, 1);
      targetScale = 1.0 - strength * (1.0 - this.config.minDampingScale);
    } else if (hasIntent && tremorRatio <= 0.35) {
      classification = 'VOLUNTARY_INTENT';
      const boost = clamp(intentDisplacement / 0.25, 0, 1);
      targetScale = 1.0 + boost * (this.config.maxDampingScale - 1.0);
    } else {
      classification = 'MIXED';
      // 混合狀態：震顫疊加主動移動，維持略低於 1 的穩健阻尼
      targetScale = clamp(1.05 - tremorRatio * 0.55, this.config.minDampingScale + 0.12, 1.05);
    }

    // 防止阻尼倍率劇烈跳變，做非對稱平滑（偵測主動位移時快速釋放降低延遲）
    const alpha = targetScale < this.smoothedScale ? 0.28 : 0.38;
    this.smoothedScale = this.smoothedScale + alpha * (targetScale - this.smoothedScale);

    this.lastMetrics = {
      tremorAmplitude: effectiveTremorAmp,
      dominantFreqHz: hasTremor ? dominantFreqHz : 0,
      intentDisplacement,
      tremorRatio,
      dampingScale: clamp(this.smoothedScale, this.config.minDampingScale, this.config.maxDampingScale),
      classification,
      harmonicPurity,
    };
    return this.lastMetrics;
  }
}
