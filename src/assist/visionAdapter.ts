import type { HandObservation, HandSide } from './hands';

export interface Landmark3D {
  x: number;
  y: number;
  z: number;
}

export interface Landmark2D {
  x: number;
  y: number;
}

const dist3D = (a: Landmark3D, b: Landmark3D): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * 將標準 21 點手部關鍵點（MediaPipe HandLandmarker 格式）轉換為純邏輯核心所需之 HandObservation。
 */
export function landmarksToObservation(
  t: number,
  side: HandSide,
  confidence: number,
  landmarks2D: readonly Landmark2D[],
  worldLandmarks3D?: readonly Landmark3D[],
): HandObservation {
  const get2D = (idx: number): Landmark2D => landmarks2D[idx] ?? { x: 0.5, y: 0.5 };

  const obs: HandObservation = {
    t,
    side,
    confidence,
    wrist2D: { x: get2D(0).x, y: get2D(0).y },
    indexMcp2D: { x: get2D(5).x, y: get2D(5).y },
    middleMcp2D: { x: get2D(9).x, y: get2D(9).y },
    pinkyMcp2D: { x: get2D(17).x, y: get2D(17).y },
  };

  if (worldLandmarks3D && worldLandmarks3D.length >= 21) {
    const thumbTip = worldLandmarks3D[4];
    const indexTip = worldLandmarks3D[8];
    const middleTip = worldLandmarks3D[12];
    const ringTip = worldLandmarks3D[16];
    if (thumbTip && indexTip) obs.pinchIndexM = dist3D(thumbTip, indexTip);
    if (thumbTip && middleTip) obs.pinchMiddleM = dist3D(thumbTip, middleTip);
    if (thumbTip && ringTip) obs.pinchRingM = dist3D(thumbTip, ringTip);

    // 以指尖到手腕距離相對掌骨長度估算四指平均彎曲度（0 = 全開, 1 = 握拳）
    const wrist = worldLandmarks3D[0];
    const fingerPairs: Array<readonly [number, number]> = [
      [5, 8],
      [9, 12],
      [13, 16],
      [17, 20],
    ];
    if (wrist) {
      let curlSum = 0;
      let validCount = 0;
      for (const [mcpIdx, tipIdx] of fingerPairs) {
        const mcp = worldLandmarks3D[mcpIdx];
        const tip = worldLandmarks3D[tipIdx];
        if (!mcp || !tip) continue;
        const palmLen = Math.max(1e-4, dist3D(wrist, mcp));
        const tipDist = dist3D(wrist, tip);
        // 伸直時 tipDist/palmLen 約 >= 1.85；握拳時約 <= 0.95
        const ratio = tipDist / palmLen;
        const curl = Math.max(0, Math.min(1, (1.85 - ratio) / 0.9));
        curlSum += curl;
        validCount += 1;
      }
      if (validCount > 0) {
        obs.meanCurl = curlSum / validCount;
      }
    }
  }

  return obs;
}

/**
 * 與 @mediapipe/tasks-vision 的 HandLandmarkerResult 結構相容之最小型別合約。
 * 採結構化介面解耦，使應用在未預載 8MB WASM 模型時維持零體積膨脹，
 * 部署實機鏡頭時可直接無痛接入 HandLandmarker.detectForVideo() 輸出。
 */
export interface MediaPipeCategoryLike {
  categoryName?: string;
  score?: number;
}

export interface MediaPipeHandResultLike {
  landmarks?: ReadonlyArray<readonly Landmark2D[]>;
  worldLandmarks?: ReadonlyArray<readonly Landmark3D[]>;
  handednesses?: ReadonlyArray<readonly MediaPipeCategoryLike[]>;
}

/**
 * 將 MediaPipe HandLandmarker 單幀多手輸出轉換為標準 HandObservation 陣列，
 * 後續可直接交由 MultiHandArbitrator 過濾照護者干擾手。
 * 注意：前置鏡頭未鏡像輸入給 MediaPipe 時，MediaPipe 的 Left/Right 係以「攝影機視角」標註，
 * 因此當 mirrorHandedness=true 時自動翻轉回使用者真實左右手，避免雙手仲裁誤懲罰慣用手。
 */
export function adaptMediaPipeHandResult(
  result: MediaPipeHandResultLike,
  timestampSec: number,
  defaultSide: HandSide = 'Right',
  mirrorHandedness = false,
): HandObservation[] {
  const hands2D = result.landmarks ?? [];
  const handsWorld = result.worldLandmarks ?? [];
  const handednesses = result.handednesses ?? [];

  const observations: HandObservation[] = [];
  for (let i = 0; i < hands2D.length; i++) {
    const lm2d = hands2D[i];
    if (!lm2d || lm2d.length < 18) continue;

    const cat = handednesses[i]?.[0];
    let side: HandSide =
      cat?.categoryName === 'Left'
        ? 'Left'
        : cat?.categoryName === 'Right'
          ? 'Right'
          : defaultSide;

    if (mirrorHandedness && (cat?.categoryName === 'Left' || cat?.categoryName === 'Right')) {
      side = side === 'Left' ? 'Right' : 'Left';
    }

    const confidence =
      typeof cat?.score === 'number' && Number.isFinite(cat.score) ? cat.score : 0.9;

    observations.push(landmarksToObservation(timestampSec, side, confidence, lm2d, handsWorld[i]));
  }
  return observations;
}

