import type { HandCalibration, HandObservation, HandSide } from './hands';

export interface ArbitratorConfig {
  /** 最低候選信心度門檻 */
  minConfidence: number;
  /** 允許偏離校準中心之最大 2D 畫面距離（超過視為照護者或背景干擾手） */
  maxDistanceFromCal: number;
  /** 鎖定連續性加權（防止兩手靠近時逐幀跳來跳去） */
  continuityBonus: number;
  /** 偏好手別加權（優先鎖定個案慣用手） */
  preferredSideBonus: number;
}

export interface ArbitrationResult {
  selected: HandObservation | null;
  lockedSide: HandSide | null;
  rejectedCount: number;
  reason: 'LOCKED' | 'PREFERRED' | 'CLOSEST' | 'EMPTY' | 'ALL_REJECTED';
}

export const DEFAULT_ARBITRATOR_CONFIG: ArbitratorConfig = {
  minConfidence: 0.55,
  maxDistanceFromCal: 0.42,
  continuityBonus: 0.25,
  preferredSideBonus: 0.35,
};

/**
 * 雙手主副仲裁器（純邏輯零 DOM 依賴）。
 * 解決臨床鏡頭常見痛點：當照護者或復健師的手伸入畫面協助調整姿勢時，
 * 透過慣用手優先、校準區空間距離守門與連續性鎖定，避免準心被干擾手搶走。
 */
export class MultiHandArbitrator {
  public readonly config: ArbitratorConfig;
  private lastLockedX: number | null = null;
  private lastLockedY: number | null = null;
  private lastLockedSide: HandSide | null = null;

  constructor(config?: Partial<ArbitratorConfig>) {
    this.config = { ...DEFAULT_ARBITRATOR_CONFIG, ...config };
  }

  reset(): void {
    this.lastLockedX = null;
    this.lastLockedY = null;
    this.lastLockedSide = null;
  }

  selectPrimary(
    candidates: readonly HandObservation[],
    preferredSide: HandSide,
    calibration: HandCalibration,
    mirrorX: boolean,
  ): ArbitrationResult {
    if (candidates.length === 0) {
      return { selected: null, lockedSide: this.lastLockedSide, rejectedCount: 0, reason: 'EMPTY' };
    }

    let bestObs: HandObservation | null = null;
    let bestScore = -Infinity;
    let bestViewX = 0;
    let bestViewY = 0;
    let bestReason: ArbitrationResult['reason'] = 'CLOSEST';

    for (const obs of candidates) {
      if (obs.confidence < this.config.minConfidence) {
        continue;
      }

      const viewX = mirrorX ? 1 - obs.middleMcp2D.x : obs.middleMcp2D.x;
      const viewY = obs.middleMcp2D.y;
      const distCal = Math.hypot(viewX - calibration.centerX, viewY - calibration.centerY);

      if (distCal > this.config.maxDistanceFromCal) {
        continue;
      }

      let score = obs.confidence - distCal * 1.4;
      let reason: ArbitrationResult['reason'] = 'CLOSEST';

      if (obs.side === preferredSide) {
        score += this.config.preferredSideBonus;
        reason = 'PREFERRED';
      }

      if (this.lastLockedX !== null && this.lastLockedY !== null) {
        const distPrev = Math.hypot(viewX - this.lastLockedX, viewY - this.lastLockedY);
        if (distPrev < 0.14 && obs.side === this.lastLockedSide) {
          score += this.config.continuityBonus;
          reason = 'LOCKED';
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestObs = obs;
        bestViewX = viewX;
        bestViewY = viewY;
        bestReason = reason;
      }
    }

    if (!bestObs) {
      return {
        selected: null,
        lockedSide: this.lastLockedSide,
        rejectedCount: candidates.length,
        reason: 'ALL_REJECTED',
      };
    }

    this.lastLockedX = bestViewX;
    this.lastLockedY = bestViewY;
    this.lastLockedSide = bestObs.side;

    return {
      selected: bestObs,
      lockedSide: bestObs.side,
      rejectedCount: Math.max(0, candidates.length - 1),
      reason: bestReason,
    };
  }
}
