/* ───────────── 真實鏡頭暗光增益與 5 點中位數光流核心（純邏輯，零 DOM／瀏覽器依賴） ─────────────
   目的：解決平價鏡頭與日常真實環境下 MediaPipe Hands 的三大實戰死穴：
   1. 室內微暗／逆光：提供純數學 Gamma／對比增益規劃與 256 階 LUT（供硬體 EV、WebGPU 着色器或 CPU LUT 協同使用）。
   2. 握拳／貼桌側手／部分遮蔽：採用 5 點星群中位數光流（5-Point Median-Flow + ZNCC 次像素追蹤），
      個別節點若被桌沿、袖口或彎曲手指遮蔽會自動剔除離群值，只要 ≥ 2 個內點有效即可穩定取位移中位數。
   3. 任意微動部位鎖定（Any-Part Lock）：不限於「長得像標準五指健康手」，點選握拳、手腕、殘肢、下巴或肩膀
      即可全程以 5 點中位數光流連續追蹤（可跳過重度 MediaPipe 推論，極致省電）。
*/

import type { LightingMetrics } from './environment';
import type { HandObservation, HandSide, Vec2 } from './hands';
import { getSharedWasmDspKernel, type ZnccGridMatchResult } from './wasmKernel';

export type TrackingPipelineMode =
  | 'MEDIAPIPE'
  | 'OPTICAL_BRIDGE'
  | 'ANY_PART_LOCK'
  | 'RELOCK_BLEND'
  | 'LOST';

export type LowLightBackend = 'OFF' | 'HARDWARE_EV' | 'WEBGPU' | 'CPU_LUT';
export type FrameSyncMode = 'RVFC' | 'POLL';

export interface LowLightEnhancementPlan {
  /** 是否應啟用推論前暗光／低對比增強 */
  active: boolean;
  /** Gamma 指數（< 1.0 表示拉亮暗部細節） */
  gamma: number;
  /** 中心對比增益倍率 */
  contrastGain: number;
  /** 亮度偏置（0..1 空間） */
  bias: number;
  /** 預估增強後平均亮度（0..1） */
  estimatedBoostedLuma: number;
  /** 簡短狀態說明 */
  label: string;
}

export interface PatchTrackerConfig {
  /** 每個星群微區塊半徑（4 → 9×9 像素，5 點共 405 取樣點） */
  patchRadius: number;
  /** 4 個衛星點相對中心點的像素偏移（64×48 網格上 ±4px） */
  constellationOffsetPx: number;
  /** 每幀局部搜尋半徑（像素，於 64×48 網格上 7px ≈ ±11% 畫面寬度） */
  searchRadius: number;
  /** 最低零均值正規化互相關（ZNCC）接受門檻（0..1） */
  minNccScore: number;
  /** 範本最低灰階標準差（低於此值視為純色／全黑鏡頭，拒絕追蹤） */
  minPatchStd: number;
  /** 中位數光流最少需要的有效內點數（1..5，預設 2；若只初始化到 1 個紋理點則允許 1） */
  minInliers: number;
  /** MediaPipe 失偵自動接力最長秒數（Any-Part 主動鎖定模式則不受此限） */
  maxBridgeSec: number;
  /** MediaPipe 恢復後的平滑融合幀數（消除瞬移） */
  relockBlendFrames: number;
  /** 接力追蹤的基礎信心度（需高於 minConfidence 以免誤觸凍結） */
  bridgeBaseConfidence: number;
}

export const DEFAULT_PATCH_TRACKER_CONFIG = {
  patchRadius: 4,
  constellationOffsetPx: 4,
  searchRadius: 7,
  minNccScore: 0.66,
  minPatchStd: 4.2,
  minInliers: 2,
  maxBridgeSec: 2.5,
  relockBlendFrames: 5,
  bridgeBaseConfidence: 0.72,
} as const satisfies PatchTrackerConfig;

export interface ConstellationPointStatus {
  x: number;
  y: number;
  score: number;
  inlier: boolean;
}

export interface PatchBridgeStepResult {
  bridged: boolean;
  mode: TrackingPipelineMode;
  obs: HandObservation | null;
  score: number;
  bridgeElapsedSec: number;
  anchorNorm: Vec2 | null;
  inlierCount: number;
  totalPoints: number;
  constellationPoints: readonly ConstellationPointStatus[];
}

export interface VisionResilienceSnapshot {
  mode: TrackingPipelineMode;
  lowLightBoostActive: boolean;
  lowLightBackend: LowLightBackend;
  lowLightGamma: number;
  estimatedBoostedLuma: number | null;
  hardwareExposureSupported: boolean;
  hardwareExposureValue: number | null;
  frameSyncMode: FrameSyncMode;
  webGpuAvailable: boolean;
  opticalBridgeActive: boolean;
  anyPartLocked: boolean;
  opticalBridgeScore: number;
  opticalBridgeElapsedSec: number;
  inlierCount: number;
  totalPoints: number;
  bridgeAnchorNorm: Vec2 | null;
  constellationPoints: readonly ConstellationPointStatus[];
  measuredCameraFps: number;
  totalBridgedFrames: number;
}

export const INITIAL_VISION_RESILIENCE: VisionResilienceSnapshot = {
  mode: 'MEDIAPIPE',
  lowLightBoostActive: false,
  lowLightBackend: 'OFF',
  lowLightGamma: 1.0,
  estimatedBoostedLuma: null,
  hardwareExposureSupported: false,
  hardwareExposureValue: null,
  frameSyncMode: 'POLL',
  webGpuAvailable: false,
  opticalBridgeActive: false,
  anyPartLocked: false,
  opticalBridgeScore: 0,
  opticalBridgeElapsedSec: 0,
  inlierCount: 0,
  totalPoints: 5,
  bridgeAnchorNorm: null,
  constellationPoints: [],
  measuredCameraFps: 0,
  totalBridgedFrames: 0,
};

const CONSTELLATION_DIRS = [
  [0, 0],
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
] as const satisfies ReadonlyArray<readonly [number, number]>;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[mid - 1] ?? upper;
  return 0.5 * (lower + upper);
}

/**
 * 依據即時畫面亮度與對比，決定是否啟動推論前暗光 Gamma／對比增強。
 */
export function computeLowLightEnhancement(
  lighting: LightingMetrics | null,
  enabled = true,
): LowLightEnhancementPlan {
  if (!enabled || !lighting || !Number.isFinite(lighting.meanLuma) || !Number.isFinite(lighting.contrast)) {
    return {
      active: false,
      gamma: 1.0,
      contrastGain: 1.0,
      bias: 0,
      estimatedBoostedLuma: lighting?.meanLuma ?? 0.5,
      label: '關閉',
    };
  }

  const luma = clamp(lighting.meanLuma, 0.01, 0.99);
  const contrast = clamp(lighting.contrast, 0, 0.5);

  const isDark = luma < 0.30;
  const isFlat = contrast < 0.085 && luma < 0.72;

  if (!isDark && !isFlat) {
    return {
      active: false,
      gamma: 1.0,
      contrastGain: 1.0,
      bias: 0,
      estimatedBoostedLuma: luma,
      label: '光線充足（待機）',
    };
  }

  const targetLuma = 0.46;
  let gamma = 1.0;
  if (isDark) {
    const rawGamma = Math.log(targetLuma) / Math.log(Math.max(0.05, luma));
    gamma = clamp(rawGamma, 0.42, 0.88);
  }
  const contrastGain = isFlat ? clamp(0.14 / Math.max(0.04, contrast), 1.15, 1.55) : isDark ? 1.18 : 1.0;
  const bias = isDark ? clamp((0.28 - luma) * 0.25, 0, 0.06) : 0;

  const boosted = clamp(Math.pow(luma, gamma) + bias, 0.05, 0.88);
  const label = isDark
    ? `暗光增益 γ=${gamma.toFixed(2)}`
    : `低對比拉伸 ×${contrastGain.toFixed(2)}`;

  return {
    active: true,
    gamma,
    contrastGain,
    bias,
    estimatedBoostedLuma: boosted,
    label,
  };
}

/**
 * 逆光保護局部暗部提亮曲線（與 WebGPU Retinex 著色器數學同構）：
 * - 暗部依 Gamma + shadowLift 拉起細節，讓逆光手部不再成死黑剪影；
 * - 亮部超過 highlightKnee 後以雙曲軟拐點（soft-knee）壓縮，避免背景窗戶過曝截斷。
 */
export function evaluateBacklightSafeToneCurve(
  norm: number,
  gamma: number,
  contrastGain: number,
  bias: number,
  shadowLift = 0.2,
  highlightKnee = 0.78,
): number {
  const x = clamp(norm, 0, 1);
  const safeGamma = clamp(gamma, 0.35, 2.2);
  const safeContrast = clamp(contrastGain, 0.6, 2.0);
  const safeBias = clamp(bias, -0.25, 0.25);
  const safeLift = clamp(shadowLift, 0, 0.45);
  const safeKnee = clamp(highlightKnee, 0.55, 0.95);

  // 1. 暗部非線性拉升（亮部權重自動衰減為 (1-x)^2，不拉爆高光）
  const shadowWeight = (1 - x) * (1 - x);
  const lifted = Math.pow(x, safeGamma) + safeBias + safeLift * shadowWeight * Math.sqrt(x + 0.02);

  // 2. 中心對比拉伸
  const contrasted = (lifted - 0.5) * safeContrast + 0.5;

  // 3. 高光軟拐點保護（確保單調遞增且嚴格落在 [0, 1]）
  if (contrasted <= safeKnee) {
    return clamp(contrasted, 0, 1);
  }
  const headroom = Math.max(0.05, 1 - safeKnee);
  const excess = contrasted - safeKnee;
  const compressed = safeKnee + headroom * (excess / (excess + headroom));
  return clamp(compressed, 0, 1);
}

/**
 * 預先建構 256 階影像增強查找表（LUT），使單幀 320×240 CPU 退路增強低於 1ms。
 */
export function buildLowLightLut(
  gamma: number,
  contrastGain: number,
  bias: number,
  shadowLift = 0.0,
  highlightKnee = 0.92,
): Uint8Array {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const out = evaluateBacklightSafeToneCurve(
      i / 255,
      gamma,
      contrastGain,
      bias,
      shadowLift,
      highlightKnee,
    );
    lut[i] = Math.round(out * 255);
  }
  return lut;
}

/**
 * 以 LUT 原地增強 RGBA 影像緩衝區（僅處理 RGB，維持 Alpha）。
 */
export function applyLumaLutToRgba(rgba: Uint8ClampedArray, lut: Uint8Array): void {
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    rgba[i] = lut[r] ?? r;
    rgba[i + 1] = lut[g] ?? g;
    rgba[i + 2] = lut[b] ?? b;
  }
}

/**
 * 從 RGBA 影像緩衝區同步萃取灰階網格與全畫面亮度／對比指標（一次掃描雙用途）。
 */
export function extractLumaGridAndLighting(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  outGrid?: Uint8Array,
): { grid: Uint8Array; lighting: LightingMetrics } {
  const count = width * height;
  const grid = outGrid && outGrid.length === count ? outGrid : new Uint8Array(count);
  let sumInt = 0;
  let sumSqInt = 0;

  for (let p = 0, i = 0; p < count; p++, i += 4) {
    const y = (54 * (rgba[i] ?? 0) + 183 * (rgba[i + 1] ?? 0) + 19 * (rgba[i + 2] ?? 0) + 128) >> 8;
    grid[p] = y;
    sumInt += y;
    sumSqInt += y * y;
  }

  const meanLuma = count > 0 ? sumInt / (count * 255) : 0;
  const variance = count > 0 ? Math.max(0, sumSqInt / (count * 65025) - meanLuma * meanLuma) : 0;
  return {
    grid,
    lighting: {
      meanLuma,
      contrast: Math.sqrt(variance),
    },
  };
}

interface StoredPalmGeometry {
  side: HandSide;
  wristRel: Vec2;
  indexRel: Vec2;
  pinkyRel: Vec2;
  meanCurl?: number;
}

interface ConstellationTemplateNode {
  offsetPxX: number;
  offsetPxY: number;
  patch: Float32Array;
  norm: number;
  valid: boolean;
}

/**
 * 純數學 5 點中位數光流追蹤器（Multi-Point Median-Flow ZNCC + 次像素細化 + 任意部位主動鎖定）。
 * 相較單點區塊追蹤，即使高達 50% 區域被桌沿、袖口或手指遮擋，其餘有效內點取中位數仍可穩定跟隨。
 */
export class PatchBridgeTracker {
  private readonly cfg: PatchTrackerConfig;
  private nodes: ConstellationTemplateNode[] = [];
  private anchorNorm: Vec2 | null = null;
  private geom: StoredPalmGeometry | null = null;

  private bridgeStartSec: number | null = null;
  private bridgeActive = false;
  private anyPartLocked = false;
  private relockFramesLeft = 0;
  private relockFromAnchor: Vec2 | null = null;
  private totalBridgedFrames = 0;
  private readonly wasmGridMatch: ZnccGridMatchResult = { bestX: 0, bestY: 0, bestScore: -2 };

  constructor(config?: Partial<PatchTrackerConfig>) {
    this.cfg = { ...DEFAULT_PATCH_TRACKER_CONFIG, ...config };
  }

  reset(): void {
    this.nodes = [];
    this.anchorNorm = null;
    this.geom = null;
    this.bridgeStartSec = null;
    this.bridgeActive = false;
    this.anyPartLocked = false;
    this.relockFramesLeft = 0;
    this.relockFromAnchor = null;
  }

  isAnyPartLocked(): boolean {
    return this.anyPartLocked && this.hasTemplate();
  }

  unlockAnyPart(): void {
    this.anyPartLocked = false;
    this.bridgeStartSec = null;
  }

  getTotalBridgedFrames(): number {
    return this.totalBridgedFrames;
  }

  hasTemplate(): boolean {
    return (
      this.anchorNorm !== null &&
      this.geom !== null &&
      this.nodes.some((n) => n.valid)
    );
  }

  private captureConstellation(
    grid: Uint8Array,
    width: number,
    height: number,
    centerPxX: number,
    centerPxY: number,
  ): number {
    const r = this.cfg.patchRadius;
    const size = r * 2 + 1;
    const step = this.cfg.constellationOffsetPx;
    const nextNodes: ConstellationTemplateNode[] = [];
    let validCount = 0;

    for (const [dirX, dirY] of CONSTELLATION_DIRS) {
      const offX = dirX * step;
      const offY = dirY * step;
      const cx = clamp(Math.round(centerPxX + offX), r, width - 1 - r);
      const cy = clamp(Math.round(centerPxY + offY), r, height - 1 - r);
      const patch = new Float32Array(size * size);

      let sum = 0;
      let idx = 0;
      for (let dy = -r; dy <= r; dy++) {
        const rowOffset = (cy + dy) * width;
        for (let dx = -r; dx <= r; dx++) {
          const val = grid[rowOffset + (cx + dx)] ?? 0;
          patch[idx++] = val;
          sum += val;
        }
      }

      const mean = sum / patch.length;
      let sqSum = 0;
      for (let i = 0; i < patch.length; i++) {
        const centered = (patch[i] ?? 0) - mean;
        patch[i] = centered;
        sqSum += centered * centered;
      }

      const std = Math.sqrt(sqSum / patch.length);
      const valid = std >= this.cfg.minPatchStd;
      if (valid) validCount += 1;

      nextNodes.push({
        offsetPxX: cx - centerPxX,
        offsetPxY: cy - centerPxY,
        patch,
        norm: Math.sqrt(sqSum),
        valid,
      });
    }

    if (validCount > 0) {
      this.nodes = nextNodes;
    }
    return validCount;
  }

  private computeNodeZnccAt(
    node: ConstellationTemplateNode,
    grid: Uint8Array,
    width: number,
    cx: number,
    cy: number,
  ): number {
    if (!node.valid || node.norm <= 1e-6) return -1;
    const r = this.cfg.patchRadius;
    const n = node.patch.length;

    let sum = 0;
    for (let dy = -r; dy <= r; dy++) {
      const rowOffset = (cy + dy) * width;
      for (let dx = -r; dx <= r; dx++) {
        sum += grid[rowOffset + (cx + dx)] ?? 0;
      }
    }
    const mean = sum / n;

    let dot = 0;
    let sq = 0;
    let idx = 0;
    for (let dy = -r; dy <= r; dy++) {
      const rowOffset = (cy + dy) * width;
      for (let dx = -r; dx <= r; dx++) {
        const diff = (grid[rowOffset + (cx + dx)] ?? 0) - mean;
        dot += diff * (node.patch[idx++] ?? 0);
        sq += diff * diff;
      }
    }

    const candStd = Math.sqrt(sq / n);
    if (candStd < this.cfg.minPatchStd * 0.6 || sq <= 1e-6) {
      return -1;
    }
    return dot / (node.norm * Math.sqrt(sq));
  }

  /**
   * 任意部位主動鎖定：使用者點選鏡頭畫面中任何能微動的身體部位（拳頭、手腕、殘肢、下巴、肩膀），
   * 直接建立 5 點星群範本，不需依賴 MediaPipe 辨識標準五指手掌。
   */
  lockCustomAnchor(
    grid: Uint8Array | null,
    width: number,
    height: number,
    anchorNorm: Vec2,
    side: HandSide = 'Right',
  ): boolean {
    if (!grid || width <= this.cfg.patchRadius * 2 + 2 || height <= this.cfg.patchRadius * 2 + 2) {
      return false;
    }
    const safeAnchor: Vec2 = {
      x: clamp(anchorNorm.x, 0.06, 0.94),
      y: clamp(anchorNorm.y, 0.06, 0.94),
    };
    const validCount = this.captureConstellation(
      grid,
      width,
      height,
      safeAnchor.x * (width - 1),
      safeAnchor.y * (height - 1),
    );
    if (validCount === 0) {
      return false;
    }

    this.anchorNorm = safeAnchor;
    this.geom = {
      side,
      wristRel: { x: 0, y: 0.14 },
      indexRel: { x: -0.07, y: 0.015 },
      pinkyRel: { x: 0.07, y: 0.015 },
      meanCurl: 0.85,
    };
    this.anyPartLocked = true;
    this.bridgeActive = true;
    this.bridgeStartSec = null;
    this.relockFramesLeft = 0;
    this.relockFromAnchor = null;
    return true;
  }

  /**
   * MediaPipe 成功偵測到手部時呼叫：更新 5 點星群範本與掌心幾何，並在剛從光流接力恢復時執行平滑融合。
   */
  updateFromMediaPipe(
    grid: Uint8Array | null,
    width: number,
    height: number,
    obs: HandObservation,
  ): { obs: HandObservation; mode: TrackingPipelineMode } {
    this.anyPartLocked = false;
    const rawAnchor: Vec2 = { x: obs.middleMcp2D.x, y: obs.middleMcp2D.y };

    if (this.bridgeActive && this.anchorNorm) {
      this.bridgeActive = false;
      this.bridgeStartSec = null;
      this.relockFramesLeft = this.cfg.relockBlendFrames;
      this.relockFromAnchor = { ...this.anchorNorm };
    }

    let finalObs = obs;
    let mode: TrackingPipelineMode = 'MEDIAPIPE';

    if (this.relockFramesLeft > 0 && this.relockFromAnchor) {
      const progress = 1 - (this.relockFramesLeft - 1) / Math.max(1, this.cfg.relockBlendFrames);
      const blendX = this.relockFromAnchor.x + (rawAnchor.x - this.relockFromAnchor.x) * progress;
      const blendY = this.relockFromAnchor.y + (rawAnchor.y - this.relockFromAnchor.y) * progress;
      const shiftX = blendX - rawAnchor.x;
      const shiftY = blendY - rawAnchor.y;

      finalObs = {
        ...obs,
        wrist2D: { x: obs.wrist2D.x + shiftX, y: obs.wrist2D.y + shiftY },
        middleMcp2D: { x: blendX, y: blendY },
        indexMcp2D: { x: obs.indexMcp2D.x + shiftX, y: obs.indexMcp2D.y + shiftY },
        pinkyMcp2D: { x: obs.pinkyMcp2D.x + shiftX, y: obs.pinkyMcp2D.y + shiftY },
      };

      this.relockFramesLeft -= 1;
      if (this.relockFramesLeft <= 0) {
        this.relockFromAnchor = null;
      }
      mode = 'RELOCK_BLEND';
    }

    this.anchorNorm = { x: finalObs.middleMcp2D.x, y: finalObs.middleMcp2D.y };
    this.geom = {
      side: finalObs.side,
      wristRel: {
        x: finalObs.wrist2D.x - finalObs.middleMcp2D.x,
        y: finalObs.wrist2D.y - finalObs.middleMcp2D.y,
      },
      indexRel: {
        x: finalObs.indexMcp2D.x - finalObs.middleMcp2D.x,
        y: finalObs.indexMcp2D.y - finalObs.middleMcp2D.y,
      },
      pinkyRel: {
        x: finalObs.pinkyMcp2D.x - finalObs.middleMcp2D.x,
        y: finalObs.pinkyMcp2D.y - finalObs.middleMcp2D.y,
      },
      meanCurl: finalObs.meanCurl,
    };

    if (grid && width > this.cfg.patchRadius * 2 + 2 && height > this.cfg.patchRadius * 2 + 2) {
      this.captureConstellation(
        grid,
        width,
        height,
        finalObs.middleMcp2D.x * (width - 1),
        finalObs.middleMcp2D.y * (height - 1),
      );
    }

    return { obs: finalObs, mode };
  }

  /**
   * 執行 5 點中位數光流追蹤：同時服務 MediaPipe 漏偵自動接力（OPTICAL_BRIDGE）
   * 與任意部位主動鎖定模式（ANY_PART_LOCK）。
   */
  trackDropout(
    grid: Uint8Array | null,
    width: number,
    height: number,
    timestampSec: number,
  ): PatchBridgeStepResult {
    const emptyResult = (elapsed = 0): PatchBridgeStepResult => ({
      bridged: false,
      mode: 'LOST',
      obs: null,
      score: 0,
      bridgeElapsedSec: elapsed,
      anchorNorm: null,
      inlierCount: 0,
      totalPoints: CONSTELLATION_DIRS.length,
      constellationPoints: [],
    });

    if (!grid || !this.anchorNorm || !this.geom || this.nodes.length === 0) {
      this.bridgeActive = false;
      this.bridgeStartSec = null;
      return emptyResult(0);
    }

    if (this.bridgeStartSec === null) {
      this.bridgeStartSec = timestampSec;
    }
    const elapsedSec = Math.max(0, timestampSec - this.bridgeStartSec);
    if (!this.anyPartLocked && elapsedSec > this.cfg.maxBridgeSec) {
      this.bridgeActive = false;
      return emptyResult(elapsedSec);
    }

    const r = this.cfg.patchRadius;
    const sr = this.cfg.searchRadius;
    const minCx = r;
    const maxCx = width - 1 - r;
    const minCy = r;
    const maxCy = height - 1 - r;
    if (maxCx <= minCx || maxCy <= minCy) {
      return emptyResult(elapsedSec);
    }

    const prevCenterPxX = this.anchorNorm.x * (width - 1);
    const prevCenterPxY = this.anchorNorm.y * (height - 1);

    const validTemplateNodes = this.nodes.filter((n) => n.valid).length;
    const requiredInliers = Math.min(this.cfg.minInliers, Math.max(1, validTemplateNodes));

    const inlierDx: number[] = [];
    const inlierDy: number[] = [];
    const inlierScores: number[] = [];
    const constellationPoints: ConstellationPointStatus[] = [];

    const candidateNodes: Array<{
      index: number;
      dx: number;
      dy: number;
      score: number;
    }> = [];

    const wasmKernel = getSharedWasmDspKernel();
    const patchSize = r * 2 + 1;
    const wasmGridReady = wasmKernel.isActive() && wasmKernel.uploadLumaImage(grid);

    for (let nodeIdx = 0; nodeIdx < this.nodes.length; nodeIdx++) {
      const node = this.nodes[nodeIdx];
      if (!node) continue;
      const expectedX = prevCenterPxX + node.offsetPxX;
      const expectedY = prevCenterPxY + node.offsetPxY;
      const expPxX = clamp(Math.round(expectedX), minCx, maxCx);
      const expPxY = clamp(Math.round(expectedY), minCy, maxCy);

      if (!node.valid) {
        constellationPoints.push({
          x: clamp(expectedX / Math.max(1, width - 1), 0, 1),
          y: clamp(expectedY / Math.max(1, height - 1), 0, 1),
          score: 0,
          inlier: false,
        });
        continue;
      }

      const startX = Math.max(minCx, expPxX - sr);
      const endX = Math.min(maxCx, expPxX + sr);
      const startY = Math.max(minCy, expPxY - sr);
      const endY = Math.min(maxCy, expPxY + sr);

      let bestScore = -1;
      let bestX = expPxX;
      let bestY = expPxY;
      let usedWasmGrid = false;

      if (wasmGridReady && node.norm > 1e-6 && wasmKernel.uploadCenteredTemplate(node.patch)) {
        const m = wasmKernel.simdZnccSearchGridUploaded(
          width,
          node.norm * node.norm,
          startX - r,
          startY - r,
          endX - r,
          endY - r,
          1,
          patchSize,
          this.wasmGridMatch,
        );
        const candX = m.bestX + r;
        const candY = m.bestY + r;
        // 透過低變異數保護驗證勝出候選點，確保平坦雜訊區絕不誤鎖
        const verified = this.computeNodeZnccAt(node, grid, width, candX, candY);
        if (verified >= 0 || m.bestScore < this.cfg.minNccScore) {
          bestScore = verified;
          bestX = candX;
          bestY = candY;
          usedWasmGrid = true;
        }
      }

      if (!usedWasmGrid) {
        for (let cy = startY; cy <= endY; cy++) {
          for (let cx = startX; cx <= endX; cx++) {
            const s = this.computeNodeZnccAt(node, grid, width, cx, cy);
            if (s > bestScore) {
              bestScore = s;
              bestX = cx;
              bestY = cy;
            }
          }
        }
      }

      let subX = bestX;
      let subY = bestY;
      if (bestScore >= this.cfg.minNccScore) {
        if (bestX > startX && bestX < endX) {
          const sL = this.computeNodeZnccAt(node, grid, width, bestX - 1, bestY);
          const sR = this.computeNodeZnccAt(node, grid, width, bestX + 1, bestY);
          const denom = sL - 2 * bestScore + sR;
          if (Math.abs(denom) > 1e-5) {
            subX += clamp((0.5 * (sL - sR)) / denom, -0.5, 0.5);
          }
        }
        if (bestY > startY && bestY < endY) {
          const sU = this.computeNodeZnccAt(node, grid, width, bestX, bestY - 1);
          const sD = this.computeNodeZnccAt(node, grid, width, bestX, bestY + 1);
          const denom = sU - 2 * bestScore + sD;
          if (Math.abs(denom) > 1e-5) {
            subY += clamp((0.5 * (sU - sD)) / denom, -0.5, 0.5);
          }
        }
      }

      const isScoreOk = bestScore >= this.cfg.minNccScore;
      const pointIndex = constellationPoints.length;
      if (isScoreOk) {
        candidateNodes.push({
          index: pointIndex,
          dx: subX - expectedX,
          dy: subY - expectedY,
          score: bestScore,
        });
      }

      constellationPoints.push({
        x: clamp(subX / Math.max(1, width - 1), 0, 1),
        y: clamp(subY / Math.max(1, height - 1), 0, 1),
        score: Math.max(0, bestScore),
        inlier: isScoreOk,
      });
    }

    // 空間一致性剔除（Median-Flow 共識過濾）：若單節點被遮蔽而誤吸附至鄰近邊緣，將其標記為離群值
    if (candidateNodes.length >= 3) {
      const coarseMedDx = median(candidateNodes.map((c) => c.dx));
      const coarseMedDy = median(candidateNodes.map((c) => c.dy));
      const maxConsensusErrPx = 2.2;
      for (const cand of candidateNodes) {
        const err = Math.hypot(cand.dx - coarseMedDx, cand.dy - coarseMedDy);
        if (err <= maxConsensusErrPx) {
          inlierDx.push(cand.dx);
          inlierDy.push(cand.dy);
          inlierScores.push(cand.score);
        } else {
          const existing = constellationPoints[cand.index];
          if (existing) {
            constellationPoints[cand.index] = {
              ...existing,
              inlier: false,
            };
          }
        }
      }
    } else {
      for (const cand of candidateNodes) {
        inlierDx.push(cand.dx);
        inlierDy.push(cand.dy);
        inlierScores.push(cand.score);
      }
    }

    if (inlierDx.length < requiredInliers) {
      this.bridgeActive = false;
      return {
        bridged: false,
        mode: 'LOST',
        obs: null,
        score: inlierScores.length > 0 ? median(inlierScores) : 0,
        bridgeElapsedSec: elapsedSec,
        anchorNorm: null,
        inlierCount: inlierDx.length,
        totalPoints: this.nodes.length,
        constellationPoints,
      };
    }

    // 中位數光流融合：對單側遮蔽或高光反光具高度魯棒性
    const medDx = median(inlierDx);
    const medDy = median(inlierDy);
    const medScore = median(inlierScores);

    const nextPxX = clamp(prevCenterPxX + medDx, minCx, maxCx);
    const nextPxY = clamp(prevCenterPxY + medDy, minCy, maxCy);
    const nextNorm: Vec2 = {
      x: clamp(nextPxX / Math.max(1, width - 1), 0.01, 0.99),
      y: clamp(nextPxY / Math.max(1, height - 1), 0.01, 0.99),
    };

    // 僅在多數內點且高度一致時保守刷新星群範本，跟隨光線緩慢變化且避免遮蔽污染
    if (inlierDx.length >= Math.min(3, validTemplateNodes) && medScore >= 0.85) {
      this.captureConstellation(grid, width, height, nextPxX, nextPxY);
    }

    this.anchorNorm = nextNorm;
    this.bridgeActive = true;
    this.totalBridgedFrames += 1;

    const qualityFactor = clamp(
      (medScore - this.cfg.minNccScore) / Math.max(0.05, 1 - this.cfg.minNccScore),
      0,
      1,
    );
    const inlierRatio = inlierDx.length / Math.max(1, this.nodes.length);
    const decayFactor = this.anyPartLocked
      ? 1
      : clamp(1 - (elapsedSec / this.cfg.maxBridgeSec) * 0.12, 0.85, 1);
    const bridgedConfidence = clamp(
      (this.cfg.bridgeBaseConfidence + 0.08 * qualityFactor + 0.06 * inlierRatio) * decayFactor,
      0.66,
      0.86,
    );

    const obs: HandObservation = {
      t: timestampSec,
      side: this.geom.side,
      confidence: bridgedConfidence,
      middleMcp2D: { ...nextNorm },
      wrist2D: {
        x: clamp(nextNorm.x + this.geom.wristRel.x, 0, 1),
        y: clamp(nextNorm.y + this.geom.wristRel.y, 0, 1),
      },
      indexMcp2D: {
        x: clamp(nextNorm.x + this.geom.indexRel.x, 0, 1),
        y: clamp(nextNorm.y + this.geom.indexRel.y, 0, 1),
      },
      pinkyMcp2D: {
        x: clamp(nextNorm.x + this.geom.pinkyRel.x, 0, 1),
        y: clamp(nextNorm.y + this.geom.pinkyRel.y, 0, 1),
      },
      meanCurl: this.geom.meanCurl,
    };

    return {
      bridged: true,
      mode: this.anyPartLocked ? 'ANY_PART_LOCK' : 'OPTICAL_BRIDGE',
      obs,
      score: medScore,
      bridgeElapsedSec: elapsedSec,
      anchorNorm: nextNorm,
      inlierCount: inlierDx.length,
      totalPoints: this.nodes.length,
      constellationPoints,
    };
  }
}
