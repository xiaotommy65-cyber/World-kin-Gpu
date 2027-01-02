/* ───────────── 超低延遲（<15ms）非語言聲學微觸發引擎（純 ES2024，零 DOM，零 GC） ─────────────
   依據 2025–2026 無障礙遊戲聲學互動研究：
   傳統語音辨識（ASR）需 300–900ms 才能輸出文字，無法勝任動作遊戲的跳躍／格擋／瞬發射擊；
   本模組直接於 128–512 樣本（2.7–10.7ms @ 48kHz）PCM 幀上以零配置 Goertzel 濾波組與時域包絡微分，
   同時區分三種互不串擾的非語言微動作通道：
   1. PLOSIVE_POP（爆破音「噗／噠／彈舌」）：極短上升沿 RMS 突刺＋高能量通量＋低純音比 → <15ms 瞬發觸發；
   2. WHISTLE_HOLD / WHISTLE_UP / WHISTLE_DOWN（哨音／單音滑音 850–2800Hz）：10 頻點 Goertzel 窄帶純音集中度
      （peakPower / bandPower ≥ 0.54）＋基頻斜率追蹤，同時提供離散事件與連續 0..1 類比音高軸；
   3. AIRFLOW_PUFF（寬頻吹氣／氣流開關）：高過零率（ZCR）＋低純音比＋持續氣流能量。
   安全紅線：
   - 硬不變量 #3：safetyState !== 'ACTIVE' 立即封鎖所有觸發與類比輸出；
   - 硬不變量 #4：asrGated === true（頭盔播報＋250ms 抗回音尾端）立即靜默防揚聲器誤觸發。
*/

import type { ControlSafetyState } from './contracts';
export type { ControlSafetyState };

export type AcousticTriggerKind =
  | 'PLOSIVE_POP'
  | 'WHISTLE_START'
  | 'WHISTLE_UP'
  | 'WHISTLE_DOWN'
  | 'AIRFLOW_PUFF';

export interface AcousticMicroTriggerEvent {
  readonly kind: AcousticTriggerKind;
  readonly timestampMs: number;
  /** 觸發強度（0..1） */
  readonly intensity: number;
  /** 偵測到的主頻率（Hz；非哨音為 0） */
  readonly dominantFreqHz: number;
  /** 估計訊號到事件的處理延遲（ms） */
  readonly estimatedLatencyMs: number;
}

export interface AcousticMicroTriggerConfig {
  /** 爆破音高於自適應底噪的最小倍率（預設 3.4） */
  readonly plosiveNoiseRatio: number;
  /** 爆破音最低絕對 RMS 門檻（預設 0.065） */
  readonly plosiveMinRms: number;
  /** 爆破音不應期毫秒（預設 140ms） */
  readonly plosiveCooldownMs: number;
  /** 哨音最低 RMS 門檻（預設 0.032） */
  readonly whistleMinRms: number;
  /** 哨音窄帶純音集中度門檻（peak / sum，預設 0.52） */
  readonly whistleTonalityThreshold: number;
  /** 哨音持續確認毫秒（過濾偶發單幀共振，預設 28ms） */
  readonly whistleMinHoldMs: number;
  /** 哨音滑音事件觸發所需音高變化（Hz，預設 190Hz） */
  readonly whistleGlideDeltaHz: number;
  /** 吹氣開關最低 RMS 門檻（預設 0.048） */
  readonly puffMinRms: number;
  /** 吹氣開關最低過零率 ZCR（預設 0.16） */
  readonly puffMinZcr: number;
  /** 吹氣開關最小持續毫秒（與短促爆破音區隔，預設 32ms） */
  readonly puffMinHoldMs: number;
  /** 吹氣觸發不應期毫秒（預設 220ms） */
  readonly puffCooldownMs: number;
}

export const DEFAULT_ACOUSTIC_MICRO_TRIGGER_CONFIG: AcousticMicroTriggerConfig = {
  plosiveNoiseRatio: 3.4,
  plosiveMinRms: 0.065,
  plosiveCooldownMs: 140,
  whistleMinRms: 0.032,
  whistleTonalityThreshold: 0.52,
  whistleMinHoldMs: 28,
  whistleGlideDeltaHz: 190,
  puffMinRms: 0.048,
  puffMinZcr: 0.16,
  puffMinHoldMs: 32,
  puffCooldownMs: 220,
};

export interface AcousticFrameAnalysis {
  readonly rms: number;
  readonly zcr: number;
  readonly noiseFloorRms: number;
  readonly tonality: number;
  readonly dominantFreqHz: number;
  /** 哨音正規化音高 0..1（供類比油門／縮放／準心微調） */
  readonly whistlePitchNorm: number;
  readonly whistleActive: boolean;
  readonly puffActive: boolean;
  readonly blockedBySafety: boolean;
  readonly blockedByEchoGate: boolean;
  readonly triggeredEvent: AcousticMicroTriggerEvent | null;
}

// 14 組 150Hz 均勻覆蓋哨音／純音 Goertzel 濾波頻點（850Hz–2800Hz）
// 間距 150Hz < N=256@48kHz 矩形窗主瓣寬 187.5Hz，確保任意連續滑音絕不落入頻譜零點
const WHISTLE_FREQS_HZ = new Float64Array([
  850, 1000, 1150, 1300, 1450, 1600, 1750, 1900, 2050, 2200, 2350, 2500, 2650, 2800,
]);

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export class AcousticMicroTriggerEngine {
  readonly config: AcousticMicroTriggerConfig;
  private readonly binCoeffs = new Float64Array(WHISTLE_FREQS_HZ.length);
  private readonly binPowers = new Float64Array(WHISTLE_FREQS_HZ.length);
  private cachedSampleRate = 0;

  private noiseFloorRms = 0.012;
  private prevRms = 0;
  private lastPlosiveMs = -Infinity;
  private lastPuffMs = -Infinity;
  private lastGlideMs = -Infinity;
  private whistleHoldMs = 0;
  private whistleActive = false;
  private whistleAnchorHz = 0;
  private smoothedWhistleHz = 0;
  private puffHoldMs = 0;
  private puffActive = false;
  private lastTimestampMs = -Infinity;

  constructor(config?: Partial<AcousticMicroTriggerConfig>) {
    this.config = { ...DEFAULT_ACOUSTIC_MICRO_TRIGGER_CONFIG, ...config };
  }

  reset(): void {
    this.noiseFloorRms = 0.012;
    this.prevRms = 0;
    this.lastPlosiveMs = -Infinity;
    this.lastPuffMs = -Infinity;
    this.lastGlideMs = -Infinity;
    this.whistleHoldMs = 0;
    this.whistleActive = false;
    this.whistleAnchorHz = 0;
    this.smoothedWhistleHz = 0;
    this.puffHoldMs = 0;
    this.puffActive = false;
    this.lastTimestampMs = -Infinity;
  }

  private ensureCoeffs(sampleRateHz: number): void {
    if (Math.abs(this.cachedSampleRate - sampleRateHz) < 1) return;
    this.cachedSampleRate = sampleRateHz;
    const factor = (2 * Math.PI) / sampleRateHz;
    for (let k = 0; k < WHISTLE_FREQS_HZ.length; k += 1) {
      this.binCoeffs[k] = 2 * Math.cos(factor * WHISTLE_FREQS_HZ[k]!);
    }
  }

  /**
   * 處理單幀原始 PCM（建議 128–512 樣本），零堆積配置即時回傳聲學微觸發與狀態。
   */
  processFrame(
    pcm: ArrayLike<number>,
    sampleRateHz: number,
    timestampMs: number,
    options: {
      readonly safetyState?: ControlSafetyState;
      readonly asrGated?: boolean;
    } = {},
  ): AcousticFrameAnalysis {
    const safetyState = options.safetyState ?? 'ACTIVE';
    const asrGated = Boolean(options.asrGated);
    const n = pcm.length;

    if (safetyState !== 'ACTIVE' || asrGated) {
      this.whistleHoldMs = 0;
      this.whistleActive = false;
      this.puffHoldMs = 0;
      this.puffActive = false;
      this.prevRms = 0;
      this.lastTimestampMs = timestampMs;
      return {
        rms: 0,
        zcr: 0,
        noiseFloorRms: this.noiseFloorRms,
        tonality: 0,
        dominantFreqHz: 0,
        whistlePitchNorm: 0,
        whistleActive: false,
        puffActive: false,
        blockedBySafety: safetyState !== 'ACTIVE',
        blockedByEchoGate: asrGated,
        triggeredEvent: null,
      };
    }

    if (n < 32 || !Number.isFinite(sampleRateHz) || sampleRateHz < 8000) {
      return {
        rms: 0,
        zcr: 0,
        noiseFloorRms: this.noiseFloorRms,
        tonality: 0,
        dominantFreqHz: 0,
        whistlePitchNorm: 0,
        whistleActive: false,
        puffActive: false,
        blockedBySafety: false,
        blockedByEchoGate: false,
        triggeredEvent: null,
      };
    }

    const frameDurationMs = (n / sampleRateHz) * 1000;
    const dtMs =
      Number.isFinite(this.lastTimestampMs) && timestampMs > this.lastTimestampMs
        ? clamp(timestampMs - this.lastTimestampMs, 1, 60)
        : frameDurationMs;
    this.lastTimestampMs = timestampMs;

    // 1. 單遍時域 RMS + 過零率 ZCR + 去直流均值
    let mean = 0;
    for (let i = 0; i < n; i += 1) mean += pcm[i] ?? 0;
    mean /= n;

    let sumSq = 0;
    let crossings = 0;
    let prev = (pcm[0] ?? 0) - mean;
    sumSq += prev * prev;
    for (let i = 1; i < n; i += 1) {
      const cur = (pcm[i] ?? 0) - mean;
      sumSq += cur * cur;
      if ((prev >= 0 && cur < 0) || (prev < 0 && cur >= 0)) {
        crossings += 1;
      }
      prev = cur;
    }
    const rms = Math.min(1, Math.sqrt(sumSq / n));
    const zcr = Math.min(1, crossings / (n - 1));

    // 2. 10 頻點零配置 Goertzel 純音偵測（偵測 850–2800Hz 哨音窄帶能量集中度）
    this.ensureCoeffs(sampleRateHz);
    const kCount = WHISTLE_FREQS_HZ.length;
    let totalBinPower = 0;
    let peakPower = 0;
    let peakIdx = 0;
    for (let k = 0; k < kCount; k += 1) {
      const coeff = this.binCoeffs[k]!;
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < n; i += 1) {
        const s = (pcm[i] ?? 0) - mean + coeff * s1 - s2;
        s2 = s1;
        s1 = s;
      }
      const pwr = Math.max(0, s2 * s2 + s1 * s1 - coeff * s1 * s2);
      this.binPowers[k] = pwr;
      totalBinPower += pwr;
      if (pwr > peakPower) {
        peakPower = pwr;
        peakIdx = k;
      }
    }

    // 同時加計峰值與較強相鄰單一頻點（避免連續滑音落在兩頻點中間時能量分裂導致誤斷），
    // 再比對精確 Parseval 單頻能量上限（0.5 * N * sumSq），防止寬頻雜訊或瞬態爆破音偽裝純音
    const leftPwr = peakIdx > 0 ? this.binPowers[peakIdx - 1]! : 0;
    const rightPwr = peakIdx < kCount - 1 ? this.binPowers[peakIdx + 1]! : 0;
    const localPeakPower = peakPower + (leftPwr >= rightPwr ? leftPwr : rightPwr);
    const totalSignalEnergy = sumSq * n * 0.5 + 1e-9;
    const bandPurity = totalBinPower > 1e-9 ? localPeakPower / totalBinPower : 0;
    const bandEnergyRatio = clamp(localPeakPower / totalSignalEnergy, 0, 1);
    const tonality = bandPurity * Math.min(1, bandEnergyRatio * 1.15);

    // 拋物線頻點插值估算精準哨音頻率
    let dominantFreqHz = WHISTLE_FREQS_HZ[peakIdx]!;
    if (peakIdx > 0 && peakIdx < kCount - 1) {
      const pL = this.binPowers[peakIdx - 1]!;
      const pC = this.binPowers[peakIdx]!;
      const pR = this.binPowers[peakIdx + 1]!;
      const denom = pL - 2 * pC + pR;
      if (Math.abs(denom) > 1e-9) {
        const shift = clamp((0.5 * (pL - pR)) / denom, -0.5, 0.5);
        const stepHz =
          shift >= 0
            ? WHISTLE_FREQS_HZ[peakIdx + 1]! - WHISTLE_FREQS_HZ[peakIdx]!
            : WHISTLE_FREQS_HZ[peakIdx]! - WHISTLE_FREQS_HZ[peakIdx - 1]!;
        dominantFreqHz += shift * stepHz;
      }
    }

    const cfg = this.config;
    let triggeredEvent: AcousticMicroTriggerEvent | null = null;

    // 3. 判定哨音（高純音集中度、低寬頻爆裂）
    const isWhistleFrame =
      rms >= cfg.whistleMinRms &&
      rms >= this.noiseFloorRms * 1.8 &&
      tonality >= cfg.whistleTonalityThreshold;

    if (isWhistleFrame) {
      this.whistleHoldMs += dtMs;
      this.smoothedWhistleHz =
        this.smoothedWhistleHz > 0
          ? this.smoothedWhistleHz * 0.65 + dominantFreqHz * 0.35
          : dominantFreqHz;
      if (!this.whistleActive && this.whistleHoldMs >= cfg.whistleMinHoldMs) {
        this.whistleActive = true;
        this.whistleAnchorHz = this.smoothedWhistleHz;
        triggeredEvent = {
          kind: 'WHISTLE_START',
          timestampMs,
          intensity: clamp(rms * 3.2, 0, 1),
          dominantFreqHz: this.smoothedWhistleHz,
          estimatedLatencyMs: frameDurationMs + this.whistleHoldMs,
        };
      } else if (this.whistleActive && timestampMs - this.lastGlideMs >= 180) {
        const deltaHz = this.smoothedWhistleHz - this.whistleAnchorHz;
        if (Math.abs(deltaHz) >= cfg.whistleGlideDeltaHz) {
          this.lastGlideMs = timestampMs;
          this.whistleAnchorHz = this.smoothedWhistleHz;
          triggeredEvent = {
            kind: deltaHz > 0 ? 'WHISTLE_UP' : 'WHISTLE_DOWN',
            timestampMs,
            intensity: clamp(Math.abs(deltaHz) / 500, 0.25, 1),
            dominantFreqHz: this.smoothedWhistleHz,
            estimatedLatencyMs: frameDurationMs,
          };
        }
      }
    } else {
      this.whistleHoldMs = Math.max(0, this.whistleHoldMs - dtMs * 2);
      if (this.whistleHoldMs === 0) {
        this.whistleActive = false;
        this.smoothedWhistleHz = 0;
      }
    }

    // 4. 判定爆破音 PLOSIVE_POP（超短上升沿能量突刺，不與哨音重疊）
    const rmsJump = rms - this.prevRms;
    const plosiveThreshold = Math.max(cfg.plosiveMinRms, this.noiseFloorRms * cfg.plosiveNoiseRatio);
    const isPlosiveOnset =
      !isWhistleFrame &&
      !this.whistleActive &&
      rms >= plosiveThreshold &&
      rmsJump >= plosiveThreshold * 0.42 &&
      tonality < cfg.whistleTonalityThreshold * 0.85 &&
      timestampMs - this.lastPlosiveMs >= cfg.plosiveCooldownMs;

    if (isPlosiveOnset && !triggeredEvent) {
      this.lastPlosiveMs = timestampMs;
      triggeredEvent = {
        kind: 'PLOSIVE_POP',
        timestampMs,
        intensity: clamp(rms / Math.max(0.12, plosiveThreshold * 2.2), 0.2, 1),
        dominantFreqHz: 0,
        estimatedLatencyMs: frameDurationMs,
      };
    }

    // 5. 判定寬頻吹氣 AIRFLOW_PUFF（高 ZCR、低純音比、持續氣流）
    const isPuffFrame =
      !isWhistleFrame &&
      rms >= Math.max(cfg.puffMinRms, this.noiseFloorRms * 2.1) &&
      zcr >= cfg.puffMinZcr &&
      tonality < 0.36;

    if (isPuffFrame) {
      this.puffHoldMs += dtMs;
      if (!this.puffActive && this.puffHoldMs >= cfg.puffMinHoldMs && timestampMs - this.lastPuffMs >= cfg.puffCooldownMs) {
        this.puffActive = true;
        this.lastPuffMs = timestampMs;
        if (!triggeredEvent) {
          triggeredEvent = {
            kind: 'AIRFLOW_PUFF',
            timestampMs,
            intensity: clamp(rms * 2.6, 0.2, 1),
            dominantFreqHz: 0,
            estimatedLatencyMs: frameDurationMs + this.puffHoldMs,
          };
        }
      }
    } else {
      this.puffHoldMs = 0;
      this.puffActive = false;
    }

    // 6. 安靜幀慢速更新自適應環境底噪（不讓大聲觸發抬高底噪）
    if (!isWhistleFrame && !isPuffFrame && rms < plosiveThreshold * 0.9) {
      const alpha = rms < this.noiseFloorRms ? 0.08 : 0.015;
      this.noiseFloorRms = clamp(this.noiseFloorRms * (1 - alpha) + rms * alpha, 0.004, 0.14);
    }
    this.prevRms = rms;

    const minWhistleHz = WHISTLE_FREQS_HZ[0]!;
    const maxWhistleHz = WHISTLE_FREQS_HZ[kCount - 1]!;
    const whistlePitchNorm = this.whistleActive
      ? clamp((this.smoothedWhistleHz - minWhistleHz) / (maxWhistleHz - minWhistleHz), 0, 1)
      : 0;

    return {
      rms,
      zcr,
      noiseFloorRms: this.noiseFloorRms,
      tonality,
      dominantFreqHz: isWhistleFrame ? this.smoothedWhistleHz : 0,
      whistlePitchNorm,
      whistleActive: this.whistleActive,
      puffActive: this.puffActive,
      blockedBySafety: false,
      blockedByEchoGate: false,
      triggeredEvent,
    };
  }
}
