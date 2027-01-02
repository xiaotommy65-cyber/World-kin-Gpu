/* ───────────── 疲勞漂移活體錨點追蹤器（純邏輯，零瀏覽器／Three.js 依賴） ─────────────
   目的：承認真實人體在持續操作下會因重力與肌力疲勞而緩慢下垂偏移，
   而非要求弱勢使用者每三分鐘就中斷操作重新校準。

   安全契約：
   1. 只在 safety === 'OK' 且連續維持低速平穩姿勢（holdSec >= minQuietHoldSec）時，
      以極慢時間常數（driftTauSec）溫和跟隨靜息偏移。
   2. 痙攣（SPASM_CLAMPED）、低信心度（LOW_CONFIDENCE）、代償（COMPENSATION）或高速度移動期間
      完全鎖定錨點，絕不讓非自主突波污染中心基準。
   3. 總漂移量受嚴格臨床上限（maxDriftRatio * halfSpan）箝制，防止錨點無限飄走。
   4. 同時監測近段有效活動幅度相較初始校準幅度的衰減，誠實輸出疲勞指標（fatigueIndex 0..1）。
*/

import type { HandCalibration, SafetyStatus } from './hands';

export type LivingAnchorStatus = 'STABLE' | 'ADAPTING_DRIFT' | 'FATIGUE_WARNING';

export interface LivingAnchorConfig {
  /** 認定為靜止／緩慢下垂姿勢之最高速度門檻（正規化畫面座標/秒） */
  quietSpeedThreshold: number;
  /** 必須連續平穩維持多少秒才允許緩慢更新活體錨點 */
  minQuietHoldSec: number;
  /** 錨點跟隨時間常數（秒，越大越溫和） */
  driftTauSec: number;
  /** 單軸允許最大偏移占 halfSpan 的安全上限比例（預設 0.45） */
  maxDriftRatio: number;
  /** 絕對最大畫面座標漂移上限（預設 0.065，避免超廣範圍偏移） */
  maxAbsoluteDrift: number;
  /** 疲勞警告門檻（0..1，預設 0.65） */
  fatigueWarnThreshold: number;
}

export interface LivingAnchorState {
  /** 相對原始 calibration.centerX / centerY 的活體修正量（畫面座標） */
  offsetX: number;
  offsetY: number;
  /** 套用修正後的有效靜息中心 */
  effectiveCenterX: number;
  effectiveCenterY: number;
  /** 漂移量占安全上限的比例（0..1） */
  driftUtilization: number;
  /** 估計疲勞指標（0..1，結合持續偏移強度與有效振幅衰減） */
  fatigueIndex: number;
  /** 語意狀態 */
  status: LivingAnchorStatus;
}

export const DEFAULT_LIVING_ANCHOR_CONFIG: LivingAnchorConfig = {
  quietSpeedThreshold: 0.045,
  minQuietHoldSec: 1.4,
  driftTauSec: 10.0,
  maxDriftRatio: 0.45,
  maxAbsoluteDrift: 0.065,
  fatigueWarnThreshold: 0.65,
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export class LivingAnchorTracker {
  readonly config: LivingAnchorConfig;
  private offsetX = 0;
  private offsetY = 0;
  private lastT: number | null = null;
  private lastPosX: number | null = null;
  private lastPosY: number | null = null;
  private quietHoldSec = 0;
  private activeMoveSec = 0;
  private recentPeakExcursion = 0;
  private baselinePeakExcursion = 0;
  private lastState: LivingAnchorState = {
    offsetX: 0,
    offsetY: 0,
    effectiveCenterX: 0.5,
    effectiveCenterY: 0.5,
    driftUtilization: 0,
    fatigueIndex: 0,
    status: 'STABLE',
  };

  constructor(config?: Partial<LivingAnchorConfig>) {
    this.config = { ...DEFAULT_LIVING_ANCHOR_CONFIG, ...config };
  }

  reset(calibration?: Pick<HandCalibration, 'centerX' | 'centerY'>): void {
    this.offsetX = 0;
    this.offsetY = 0;
    this.lastT = null;
    this.lastPosX = null;
    this.lastPosY = null;
    this.quietHoldSec = 0;
    this.activeMoveSec = 0;
    this.recentPeakExcursion = 0;
    this.baselinePeakExcursion = 0;
    this.lastState = {
      offsetX: 0,
      offsetY: 0,
      effectiveCenterX: calibration?.centerX ?? 0.5,
      effectiveCenterY: calibration?.centerY ?? 0.5,
      driftUtilization: 0,
      fatigueIndex: 0,
      status: 'STABLE',
    };
  }

  getState(): LivingAnchorState {
    return this.lastState;
  }

  /**
   * 步進更新活體錨點
   * @param t 單調時間戳（秒）
   * @param mirroredX 鏡像後之畫面 X 座標（0..1）
   * @param mirroredY 畫面 Y 座標（0..1）
   * @param safety 當前安全狀態（非 OK 時嚴格凍結）
   * @param calibration 原始個人化校準參數
   * @param tremorRatio 當前頻域震顫占比（高震顫時降低追蹤速率以免被抖動拉偏）
   */
  step(
    t: number,
    mirroredX: number,
    mirroredY: number,
    safety: SafetyStatus,
    calibration: HandCalibration,
    tremorRatio = 0,
  ): LivingAnchorState {
    const maxShiftX = Math.min(
      this.config.maxAbsoluteDrift,
      Math.max(0.012, calibration.halfSpanX * this.config.maxDriftRatio),
    );
    const maxShiftY = Math.min(
      this.config.maxAbsoluteDrift,
      Math.max(0.012, calibration.halfSpanY * this.config.maxDriftRatio),
    );

    if (this.lastT === null || this.lastPosX === null || this.lastPosY === null) {
      this.lastT = t;
      this.lastPosX = mirroredX;
      this.lastPosY = mirroredY;
      this.lastState = {
        offsetX: this.offsetX,
        offsetY: this.offsetY,
        effectiveCenterX: calibration.centerX + this.offsetX,
        effectiveCenterY: calibration.centerY + this.offsetY,
        driftUtilization: 0,
        fatigueIndex: 0,
        status: 'STABLE',
      };
      return this.lastState;
    }

    const dt = t - this.lastT;
    if (dt <= 0) return this.lastState;
    const clampedDt = Math.min(0.25, dt);

    // 1. 非安全狀態嚴格鎖定錨點，並重置平穩計時
    if (safety !== 'OK') {
      this.lastT = t;
      this.lastPosX = mirroredX;
      this.lastPosY = mirroredY;
      this.quietHoldSec = 0;
      this.lastState = {
        ...this.lastState,
        effectiveCenterX: calibration.centerX + this.offsetX,
        effectiveCenterY: calibration.centerY + this.offsetY,
      };
      return this.lastState;
    }

    const speed = Math.hypot(mirroredX - this.lastPosX, mirroredY - this.lastPosY) / Math.max(1e-4, dt);
    this.lastT = t;
    this.lastPosX = mirroredX;
    this.lastPosY = mirroredY;

    const effCx = calibration.centerX + this.offsetX;
    const effCy = calibration.centerY + this.offsetY;
    const normExcursion = Math.hypot(
      (mirroredX - effCx) / Math.max(0.015, calibration.halfSpanX),
      (mirroredY - effCy) / Math.max(0.015, calibration.halfSpanY),
    );

    // 2. 追蹤有效振幅以估計肌力疲勞衰減
    if (normExcursion > 0.25) {
      this.activeMoveSec += clampedDt;
      if (this.baselinePeakExcursion === 0) {
        this.baselinePeakExcursion = normExcursion;
      } else if (this.activeMoveSec < 8) {
        this.baselinePeakExcursion = Math.max(this.baselinePeakExcursion, normExcursion);
      }
      this.recentPeakExcursion =
        this.recentPeakExcursion === 0
          ? normExcursion
          : this.recentPeakExcursion * 0.92 + normExcursion * 0.08;
    }

    // 3. 判斷是否處於緩慢生理下垂／靜息重定位狀態（排除大位移主動操控）
    const relFromOriginalX = mirroredX - calibration.centerX;
    const relFromOriginalY = mirroredY - calibration.centerY;
    const withinSafeEnvelope =
      Math.abs(relFromOriginalX) <= maxShiftX * 1.45 && Math.abs(relFromOriginalY) <= maxShiftY * 1.45;

    let adapting = false;
    if (speed <= this.config.quietSpeedThreshold && withinSafeEnvelope) {
      this.quietHoldSec += clampedDt;
      if (this.quietHoldSec >= this.config.minQuietHoldSec) {
        // 震顫高時減緩追蹤速度，避免局部抖動拉扯靜息中心
        const tremorDamp = 1 - clamp(tremorRatio, 0, 1) * 0.55;
        const alpha = (1 - Math.exp(-clampedDt / Math.max(0.5, this.config.driftTauSec))) * tremorDamp;
        const targetOffsetX = clamp(relFromOriginalX, -maxShiftX, maxShiftX);
        const targetOffsetY = clamp(relFromOriginalY, -maxShiftY, maxShiftY);
        this.offsetX = clamp(this.offsetX + alpha * (targetOffsetX - this.offsetX), -maxShiftX, maxShiftX);
        this.offsetY = clamp(this.offsetY + alpha * (targetOffsetY - this.offsetY), -maxShiftY, maxShiftY);
        if (Math.hypot(targetOffsetX - this.offsetX, targetOffsetY - this.offsetY) > 0.002) {
          adapting = true;
        }
      }
    } else {
      // 緩慢釋放平穩計時，避免單幀小噪點把累積清零
      this.quietHoldSec = Math.max(0, this.quietHoldSec - clampedDt * 2.0);
    }

    const driftUtil = clamp(
      Math.max(Math.abs(this.offsetX) / maxShiftX, Math.abs(this.offsetY) / maxShiftY),
      0,
      1,
    );
    const romDecay =
      this.baselinePeakExcursion > 0.4 && this.activeMoveSec >= 8
        ? clamp(1 - this.recentPeakExcursion / this.baselinePeakExcursion, 0, 1)
        : 0;
    const fatigueIndex = clamp(driftUtil * 0.65 + romDecay * 0.55, 0, 1);

    let status: LivingAnchorStatus = 'STABLE';
    if (fatigueIndex >= this.config.fatigueWarnThreshold) {
      status = 'FATIGUE_WARNING';
    } else if (adapting || driftUtil >= 0.18) {
      status = 'ADAPTING_DRIFT';
    }

    this.lastState = {
      offsetX: this.offsetX,
      offsetY: this.offsetY,
      effectiveCenterX: calibration.centerX + this.offsetX,
      effectiveCenterY: calibration.centerY + this.offsetY,
      driftUtilization: driftUtil,
      fatigueIndex,
      status,
    };
    return this.lastState;
  }
}
