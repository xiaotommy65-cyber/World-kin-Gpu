/* ───────────── 無障礙鏡頭環境前檢守門（純邏輯，零 DOM／瀏覽器依賴） ─────────────
   目的：在弱勢族群居家與平價鏡頭環境下，主動診斷「光線不足／背光過曝」、
   「手掌離鏡頭過遠或過近」、「手部貼近畫面邊緣易截斷」與「未偵測／遮蔽」，
   以白話建議引導使用者或照護者調整架設，避免因環境劣化造成誤判或挫敗。
*/

import { type HandObservation, palmScale2D } from './hands';

export type LightingLevel = 'OK' | 'TOO_DARK' | 'TOO_BRIGHT' | 'LOW_CONTRAST' | 'UNKNOWN';
export type DistanceStatus = 'OK' | 'TOO_FAR' | 'TOO_CLOSE' | 'NO_HAND';
export type EdgeStatus = 'OK' | 'EDGE_RISK' | 'NO_HAND';
export type EnvironmentOverall = 'READY' | 'WARN' | 'BLOCKED';

export interface LightingMetrics {
  /** 畫面平均亮度 0（全黑）..1（全白） */
  meanLuma: number;
  /** 亮度標準差 0..0.5，過低代表霧化、逆光或單色無細節 */
  contrast: number;
}

export interface EnvironmentThresholds {
  minLuma: number;
  maxLuma: number;
  minContrast: number;
  minPalmScale: number;
  maxPalmScale: number;
  edgeMargin: number;
  minDetectConfidence: number;
}

export const DEFAULT_ENVIRONMENT_THRESHOLDS: EnvironmentThresholds = {
  minLuma: 0.22,
  maxLuma: 0.88,
  minContrast: 0.075,
  minPalmScale: 0.065,
  maxPalmScale: 0.42,
  edgeMargin: 0.08,
  minDetectConfidence: 0.45,
};

export interface EnvironmentHealth {
  overall: EnvironmentOverall;
  lighting: LightingLevel;
  distance: DistanceStatus;
  edge: EdgeStatus;
  meanLuma: number | null;
  contrast: number | null;
  palmScale: number | null;
  issues: string[];
  guidance: string;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * 評估單幀真實鏡頭（或模擬環境壓力）的環境適配度。
 */
export function evaluateEnvironment(
  obs: HandObservation | null,
  lighting: LightingMetrics | null,
  thresholds?: Partial<EnvironmentThresholds>,
): EnvironmentHealth {
  const th: EnvironmentThresholds = { ...DEFAULT_ENVIRONMENT_THRESHOLDS, ...thresholds };
  const issues: string[] = [];

  // 1. 亮度與對比診斷
  let lightingLevel: LightingLevel = 'UNKNOWN';
  let meanLuma: number | null = null;
  let contrast: number | null = null;
  if (lighting && Number.isFinite(lighting.meanLuma) && Number.isFinite(lighting.contrast)) {
    meanLuma = clamp01(lighting.meanLuma);
    contrast = Math.max(0, Math.min(1, lighting.contrast));
    if (meanLuma < th.minLuma) {
      lightingLevel = 'TOO_DARK';
      issues.push('環境過暗，請開啟室內桌面補光或面向光源');
    } else if (meanLuma > th.maxLuma) {
      lightingLevel = 'TOO_BRIGHT';
      issues.push('畫面過曝或強烈背光，請避開窗戶直射鏡頭');
    } else if (contrast < th.minContrast) {
      lightingLevel = 'LOW_CONTRAST';
      issues.push('手掌與背景對比偏低，建議墊上素色布或調整角度');
    } else {
      lightingLevel = 'OK';
    }
  }

  // 2. 手部偵測、距離尺度與畫面邊界診斷
  let distance: DistanceStatus = 'NO_HAND';
  let edge: EdgeStatus = 'NO_HAND';
  let palmScale: number | null = null;

  if (!obs || obs.confidence < th.minDetectConfidence) {
    issues.push('目前未穩定偵測到手部（可能遮蔽或移出鏡頭），系統已保持安全凍結');
  } else {
    palmScale = palmScale2D(obs);
    if (palmScale < th.minPalmScale) {
      distance = 'TOO_FAR';
      issues.push('手掌離鏡頭偏遠，請靠近 10–15 公分以確保微動解析度');
    } else if (palmScale > th.maxPalmScale) {
      distance = 'TOO_CLOSE';
      issues.push('手掌離鏡頭過近，請後退少許避免手指超出視野');
    } else {
      distance = 'OK';
    }

    const anchors = [obs.wrist2D, obs.middleMcp2D, obs.indexMcp2D, obs.pinkyMcp2D];
    const nearEdge = anchors.some(
      (pt) =>
        pt.x < th.edgeMargin ||
        pt.x > 1 - th.edgeMargin ||
        pt.y < th.edgeMargin ||
        pt.y > 1 - th.edgeMargin,
    );
    if (nearEdge) {
      edge = 'EDGE_RISK';
      issues.push('手部貼近鏡頭邊緣，請將鏡頭稍微對準手部舒適靜息位置');
    } else {
      edge = 'OK';
    }
  }

  // 3. 綜合等級判定
  let overall: EnvironmentOverall = 'READY';
  if (lightingLevel === 'TOO_DARK' || lightingLevel === 'TOO_BRIGHT' || distance === 'NO_HAND') {
    overall = 'BLOCKED';
  } else if (
    lightingLevel === 'LOW_CONTRAST' ||
    distance === 'TOO_FAR' ||
    distance === 'TOO_CLOSE' ||
    edge === 'EDGE_RISK'
  ) {
    overall = 'WARN';
  }

  const guidance =
    issues[0] ?? '光線、距離與手部視野皆位於安全區間，可放心開始微動操作或 3 秒校準。';

  return {
    overall,
    lighting: lightingLevel,
    distance,
    edge,
    meanLuma,
    contrast,
    palmScale,
    issues,
    guidance,
  };
}
