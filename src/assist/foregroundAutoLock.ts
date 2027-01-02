/* ───────────── 前景微動顯著性自動尋鎖與雙手獨立光流橋（純 ES2024，零 DOM） ─────────────
   目的：
   1. ForegroundSaliencyAutoLocker：取代離線模式盲鎖正中央，於 6×4 候選區塊上扣除全域底噪後，
      聯合評估時間微動能量與空間紋理標準差，自動鎖定手掌、拳頭、殘肢、下巴或頭部微動部位；
   2. DualHandOpticalBridge：為左右手維護獨立 5 點中位數光流追蹤器，任一手漏偵即獨立接力，
      互不干擾也不污染另一手幾何範本。
*/

import type { HandObservation, HandSide, Vec2 } from './hands';
import { PatchBridgeTracker, type PatchBridgeStepResult, type PatchTrackerConfig } from './patchTracker';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export interface ForegroundAutoLockResult {
  /** 是否已在連續數幀穩定發現同一前景微動部位，建議觸發自動鎖定 */
  readonly readyToLock: boolean;
  /** 最佳前景微動中心（正規化座標 0..1） */
  readonly candidateNorm: Vec2 | null;
  /** 顯著性信心分數 0..1 */
  readonly confidence: number;
  /** 已連續穩定命中幀數 */
  readonly streakFrames: number;
}

export class ForegroundSaliencyAutoLocker {
  private prevGrid: Uint8Array | null = null;
  private prevW = 0;
  private prevH = 0;
  private smoothCandidate: Vec2 | null = null;
  private streakFrames = 0;
  private readonly requiredStreak: number;

  constructor(requiredStreak = 4) {
    this.requiredStreak = Math.max(2, Math.floor(requiredStreak));
  }

  reset(): void {
    this.prevGrid = null;
    this.prevW = 0;
    this.prevH = 0;
    this.smoothCandidate = null;
    this.streakFrames = 0;
  }

  /**
   * 掃描畫面候選區塊：同時要求「局部時間微動 > 全域底噪（扣除背景晃動）」與「足夠空間紋理標準差」，
   * 拒絕純色白牆與全域鏡頭抖動；連續命中即回傳最佳前景微動部位座標（適用手、拳頭、殘肢、下巴、頭部）。
   */
  observe(currGrid: Uint8Array, width: number, height: number): ForegroundAutoLockResult {
    const count = width * height;
    if (width < 24 || height < 24 || currGrid.length < count) {
      return { readyToLock: false, candidateNorm: null, confidence: 0, streakFrames: 0 };
    }

    if (!this.prevGrid || this.prevW !== width || this.prevH !== height) {
      this.prevGrid = new Uint8Array(count);
      this.prevGrid.set(currGrid.subarray(0, count));
      this.prevW = width;
      this.prevH = height;
      return { readyToLock: false, candidateNorm: null, confidence: 0, streakFrames: 0 };
    }

    let globalDiffSum = 0;
    let globalSamples = 0;
    for (let i = 0; i < count; i += 4) {
      globalDiffSum += Math.abs(currGrid[i]! - this.prevGrid[i]!);
      globalSamples += 1;
    }
    const globalNoiseFloor = globalSamples > 0 ? globalDiffSum / globalSamples : 0;

    const cols = 6;
    const rows = 4;
    const cellW = Math.floor(width / cols);
    const cellH = Math.floor(height / rows);
    let bestScore = 0;
    let bestX = 0.5;
    let bestY = 0.5;

    for (let gy = 0; gy < rows; gy++) {
      const y0 = gy * cellH;
      const y1 = Math.min(height, y0 + cellH);
      for (let gx = 0; gx < cols; gx++) {
        const x0 = gx * cellW;
        const x1 = Math.min(width, x0 + cellW);
        let motionSum = 0;
        let lumaSum = 0;
        let lumaSq = 0;
        let n = 0;
        for (let y = y0; y < y1; y += 2) {
          const rowOff = y * width;
          for (let x = x0; x < x1; x += 2) {
            const c = currGrid[rowOff + x]!;
            const p = this.prevGrid[rowOff + x]!;
            motionSum += Math.abs(c - p);
            lumaSum += c;
            lumaSq += c * c;
            n += 1;
          }
        }
        if (n <= 0) continue;
        const meanMotion = motionSum / n;
        const excessMotion = meanMotion - (globalNoiseFloor * 1.35 + 2.2);
        if (excessMotion <= 0) continue;

        const meanLuma = lumaSum / n;
        const textureStd = Math.sqrt(Math.max(0, lumaSq / n - meanLuma * meanLuma));
        if (textureStd < 5.0) continue;

        const cxNorm = (x0 + x1) * 0.5 / width;
        const cyNorm = (y0 + y1) * 0.5 / height;
        const distCenter = Math.hypot(cxNorm - 0.5, cyNorm - 0.5);
        const centerPrior = 1 - 0.25 * clamp(distCenter, 0, 1);
        const score = excessMotion * Math.min(textureStd, 40) * centerPrior;

        if (score > bestScore) {
          bestScore = score;
          bestX = cxNorm;
          bestY = cyNorm;
        }
      }
    }

    this.prevGrid.set(currGrid.subarray(0, count));

    if (bestScore < 42) {
      this.streakFrames = Math.max(0, this.streakFrames - 1);
      if (this.streakFrames === 0) this.smoothCandidate = null;
      return {
        readyToLock: false,
        candidateNorm: this.smoothCandidate,
        confidence: clamp(bestScore / 220, 0, 1),
        streakFrames: this.streakFrames,
      };
    }

    if (this.smoothCandidate) {
      const jump = Math.hypot(bestX - this.smoothCandidate.x, bestY - this.smoothCandidate.y);
      if (jump <= 0.24) {
        this.streakFrames += 1;
        this.smoothCandidate = {
          x: this.smoothCandidate.x * 0.6 + bestX * 0.4,
          y: this.smoothCandidate.y * 0.6 + bestY * 0.4,
        };
      } else {
        this.streakFrames = 1;
        this.smoothCandidate = { x: bestX, y: bestY };
      }
    } else {
      this.streakFrames = 1;
      this.smoothCandidate = { x: bestX, y: bestY };
    }

    const confidence = clamp(bestScore / 240, 0, 1);
    return {
      readyToLock: this.streakFrames >= this.requiredStreak,
      candidateNorm: this.smoothCandidate,
      confidence,
      streakFrames: this.streakFrames,
    };
  }
}

export interface DualHandBridgeResult {
  readonly observations: HandObservation[];
  readonly primaryResult: PatchBridgeStepResult | null;
  readonly bridgedSides: readonly HandSide[];
}

export class DualHandOpticalBridge {
  private readonly trackers: Record<HandSide, PatchBridgeTracker>;
  private readonly seenSide: Record<HandSide, boolean> = { Left: false, Right: false };

  constructor(config?: Partial<PatchTrackerConfig>) {
    this.trackers = {
      Left: new PatchBridgeTracker(config),
      Right: new PatchBridgeTracker(config),
    };
  }

  reset(): void {
    this.trackers.Left.reset();
    this.trackers.Right.reset();
    this.seenSide.Left = false;
    this.seenSide.Right = false;
  }

  getTracker(side: HandSide): PatchBridgeTracker {
    return this.trackers[side];
  }

  reconcile(
    lumaGrid: Uint8Array | null,
    width: number,
    height: number,
    timestampSec: number,
    detected: readonly HandObservation[],
    defaultSide: HandSide,
    opticalBridgeEnabled: boolean,
  ): DualHandBridgeResult {
    const presentSides = new Set<HandSide>();
    const out: HandObservation[] = [];
    let primaryResult: PatchBridgeStepResult | null = null;
    const bridgedSides: HandSide[] = [];

    for (let i = 0; i < detected.length; i++) {
      const obs = detected[i]!;
      presentSides.add(obs.side);
      this.seenSide[obs.side] = true;
      const updated = this.trackers[obs.side].updateFromMediaPipe(lumaGrid, width, height, obs);
      out.push(updated.obs);
      if (obs.side === defaultSide || primaryResult === null) {
        primaryResult = {
          bridged: false,
          mode: updated.mode,
          obs: updated.obs,
          score: 1,
          bridgeElapsedSec: 0,
          anchorNorm: updated.obs.middleMcp2D,
          inlierCount: 5,
          totalPoints: 5,
          constellationPoints: [],
        };
      }
    }

    if (opticalBridgeEnabled && lumaGrid) {
      const sides: readonly HandSide[] = defaultSide === 'Left' ? ['Left', 'Right'] : ['Right', 'Left'];
      for (const side of sides) {
        if (presentSides.has(side) || !this.seenSide[side]) continue;
        const tracker = this.trackers[side];
        if (!tracker.hasTemplate()) continue;
        const bridged = tracker.trackDropout(lumaGrid, width, height, timestampSec);
        if (bridged.bridged && bridged.obs) {
          out.push(bridged.obs);
          bridgedSides.push(side);
        }
        if (side === defaultSide || primaryResult === null) {
          primaryResult = bridged;
        }
      }
    }

    return { observations: out, primaryResult, bridgedSides };
  }
}
