/* ───────────── 無障礙微動手勢訊號核心（純邏輯，零瀏覽器／Three.js 依賴） ─────────────
   設計原則：輸入為抽象觀測值（HandObservation），輸出為標準化意圖（HandIntent），
   讓底層感測器可於 MediaPipe Hand、頭部微動、區域光流之間無痛替換，並可獨立抽成開源套件。

   核心管線：
   1. 臨床安全守門：追蹤信心度凍結 + 痙攣加速度熔斷（Jerk Limiter）
   2. 3 秒個人化包絡線校準（微動 2cm 重映射為 -1..+1）與照護者設定匯入／匯出
   3. 抗透視縮短尺度估算：max(dist2D(0,9), dist2D(5,17))
   4. One-Euro Filter（Casiez et al., CHI 2012）速度自適應濾波 + 死區 + sign(x)|x|^1.5 曲線
   5. worldLandmarks 對掌／握拳雙閾值遲滯 + 3 幀多數決
   6. 職能治療安全層：比例式防代償（相對 S0）+ 引擎冷卻疲勞計時器
*/

import {
  TremorIntentSeparator,
  type TremorIntentClass,
  type TremorIntentMetrics,
} from './tremorIntent';
import {
  LivingAnchorTracker,
  type LivingAnchorState,
  type LivingAnchorStatus,
} from './livingAnchor';

export type HandSide = 'Left' | 'Right';

export type HandGesture =
  | 'NEUTRAL'
  | 'OPEN_PALM'
  | 'PINCH'
  | 'OPPOSE_MIDDLE'
  | 'OPPOSE_RING'
  | 'FIST';

export type SafetyStatus =
  | 'OK'
  | 'LOW_CONFIDENCE'
  | 'SPASM_CLAMPED'
  | 'COMPENSATION'
  | 'COOLDOWN';

export interface Vec2 {
  x: number;
  y: number;
}

/** 感測層統一輸出的單幀觀測（解耦 MediaPipe / 光流 / 頭部追蹤） */
export interface HandObservation {
  /** 時間戳（秒，單調遞增） */
  t: number;
  side: HandSide;
  /** 追蹤信心度 0..1 */
  confidence: number;
  /** 2D 畫面座標（0..1，未鏡像原始值；鏡像在核心內統一處理） */
  wrist2D: Vec2;
  /** 2D 中指掌指關節（landmark 9） */
  middleMcp2D: Vec2;
  /** 2D 食指掌指關節（landmark 5） */
  indexMcp2D: Vec2;
  /** 2D 小指掌指關節（landmark 17） */
  pinkyMcp2D: Vec2;
  /** 3D 真實公尺尺度距離（來自 worldLandmarks；若感測器無手指資料可省略） */
  pinchIndexM?: number;
  pinchMiddleM?: number;
  pinchRingM?: number;
  /** 四指彎曲度均值 0（全開）..1（握拳） */
  meanCurl?: number;
}

/** 個人化校準檔（可存 IndexedDB 或供照護者快速匯入；支援單側受限之非對稱四向半寬） */
export interface HandCalibration {
  centerX: number;
  centerY: number;
  halfSpanX: number;
  halfSpanY: number;
  /** 可選：向左／負方向獨立半寬（省略時沿用 halfSpanX） */
  spanNegX?: number;
  /** 可選：向右／正方向獨立半寬（省略時沿用 halfSpanX） */
  spanPosX?: number;
  /** 可選：向上／負方向獨立半寬（省略時沿用 halfSpanY） */
  spanNegY?: number;
  /** 可選：向下／正方向獨立半寬（省略時沿用 halfSpanY） */
  spanPosY?: number;
  baseScale: number;
  baseWristX: number;
  baseWristY: number;
}

export interface HandConfig {
  /** 鏡像 X 軸（一般前置鏡頭為 true） */
  mirrorX: boolean;
  /** 信心度低於此值凍結輸入 */
  minConfidence: number;
  /** 痙攣加速度熔斷上限（正規化座標 / s^3） */
  maxJerk: number;
  /** One-Euro Filter 最低截止頻率（Hz，越小越穩） */
  minCutoff: number;
  /** One-Euro Filter 速度係數（越大快速移動延遲越低） */
  beta: number;
  /** One-Euro Filter 導數截止頻率（Hz） */
  dCutoff: number;
  /** 中心死區半徑（正規化 -1..1 空間） */
  deadzone: number;
  /** 非線性指數（預設 1.5） */
  curveExp: number;
  /** 防代償容許手腕位移比例（相對 baseScale S0） */
  compensationRatio: number;
  /** 訓練模式才因代償強制暫停；一般模式僅發出軟提示 */
  trainingMode: boolean;
  /** 是否啟用無名指次要對掌通道 */
  enableRingOpposition: boolean;
  /** 連續高專注操作多少秒觸發引擎冷卻（0 表示停用） */
  fatigueLimitSec: number;
  /** 冷卻休息時間（秒） */
  cooldownSec: number;
  /** 是否啟用頻域震顫—意圖分離器（Goertzel 4–12Hz 自適應阻尼，預設啟用） */
  enableIntentSeparator?: boolean;
  /** 是否啟用疲勞漂移活體錨點（安全護欄內溫和跟隨慢速下垂，預設啟用） */
  enableLivingAnchor?: boolean;
}

/** 系統標準化控制意圖輸出 */
export interface HandIntent {
  /** -1..+1 標準化準心／控制軸 */
  aimX: number;
  aimY: number;
  /** 相對校準尺度的推拉變化量（>0 往前推、<0 往後拉） */
  push: number;
  /** 經 3 幀多數決與遲滯防抖後的穩定手勢 */
  gesture: HandGesture;
  /** 本幀是否處於觸發動作（如捏合開火） */
  triggerDown: boolean;
  /** 本幀是否剛進入觸發動作（邊緣觸發） */
  triggerFresh: boolean;
  safety: SafetyStatus;
  /** 引擎冷卻剩餘秒數（0 表示未在冷卻） */
  cooldownRemainSec: number;
  /** 供 TelemetryLogger 記錄之原始座標 */
  rawAimX: number;
  rawAimY: number;
  /** 頻域震顫占比（0..1） */
  tremorRatio?: number;
  /** 偵測到的主導生理震顫頻率（Hz；平靜為 0） */
  dominantTremorHz?: number;
  /** 頻域震顫—意圖語意分類 */
  intentClass?: TremorIntentClass;
  /** 活體錨點漂移修正量（畫面座標） */
  anchorOffsetX?: number;
  anchorOffsetY?: number;
  /** 估計疲勞指標（0..1） */
  fatigueIndex?: number;
  /** 活體錨點語意狀態 */
  anchorStatus?: LivingAnchorStatus;
}

export const DEFAULT_HAND_CONFIG: HandConfig = {
  mirrorX: true,
  minConfidence: 0.6,
  maxJerk: 180,
  minCutoff: 1.2,
  beta: 0.08,
  dCutoff: 1.0,
  deadzone: 0.08,
  curveExp: 1.5,
  compensationRatio: 0.4,
  trainingMode: false,
  enableRingOpposition: false,
  fatigueLimitSec: 180,
  cooldownSec: 30,
  enableIntentSeparator: true,
  enableLivingAnchor: true,
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const dist2D = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 抗透視縮短手掌特徵尺度：取掌長（0→9）與掌寬（5→17）較大值 */
export function palmScale2D(
  obs: Pick<HandObservation, 'wrist2D' | 'middleMcp2D' | 'indexMcp2D' | 'pinkyMcp2D'>,
): number {
  return Math.max(dist2D(obs.wrist2D, obs.middleMcp2D), dist2D(obs.indexMcp2D, obs.pinkyMcp2D));
}

/** 死區 + 非線性反應曲線 sign(x) * |x|^exp */
export function applyResponseCurve(value: number, deadzone: number, exp: number): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const norm = clamp((abs - deadzone) / Math.max(1e-6, 1 - deadzone), 0, 1);
  return Math.sign(value) * Math.pow(norm, exp);
}

/** 支援非對稱正負方向行程之座標正規化（-1..+1）；若未設定獨立半寬則退回對稱 halfSpan */
export function mapAxisWithBounds(
  pos: number,
  center: number,
  halfSpan: number,
  negSpan?: number,
  posSpan?: number,
): number {
  const delta = pos - center;
  const span = delta < 0 ? (negSpan ?? halfSpan) : (posSpan ?? halfSpan);
  return clamp(delta / Math.max(0.015, span), -1, 1);
}

/** One-Euro Filter（Casiez, Roussel & Vogel, CHI 2012） */
export class OneEuroFilter {
  public minCutoff: number;
  public beta: number;
  public dCutoff: number;
  private prevX: number | null = null;
  private prevDx = 0;
  private prevT: number | null = null;

  constructor(minCutoff = 1.2, beta = 0.08, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(1e-4, cutoff));
    return 1 / (1 + tau / Math.max(1e-4, dt));
  }

  reset(): void {
    this.prevX = null;
    this.prevDx = 0;
    this.prevT = null;
  }

  filter(x: number, t: number, cutoffScale = 1.0): number {
    if (this.prevX === null || this.prevT === null) {
      this.prevX = x;
      this.prevT = t;
      this.prevDx = 0;
      return x;
    }
    const rawDt = t - this.prevT;
    if (rawDt <= 0) {
      return this.prevX;
    }
    const dt = Math.max(1e-4, rawDt);
    const dx = (x - this.prevX) / dt;
    const aD = OneEuroFilter.alpha(this.dCutoff, dt);
    const edx = aD * dx + (1 - aD) * this.prevDx;
    const safeScale = Math.max(0.15, cutoffScale);
    const effectiveMinCutoff = Math.max(0.08, this.minCutoff * safeScale);
    // 當頻域偵測到純往復震顫（safeScale < 0.85）時同步抑制 beta，避免高頻震顫導數誘發濾波門戶大開
    const effectiveBeta = safeScale < 0.85 ? this.beta * safeScale * safeScale : this.beta * safeScale;
    const cutoff = effectiveMinCutoff + effectiveBeta * Math.abs(edx);
    const a = OneEuroFilter.alpha(cutoff, dt);
    const out = a * x + (1 - a) * this.prevX;
    this.prevX = out;
    this.prevDx = edx;
    this.prevT = t;
    return out;
  }
}

/** 3 秒動態包絡線校準器：記錄微動極限範圍（可支援非對稱四向極限）與基準手掌尺度 S0 */
export class EnvelopeCalibrator {
  private active = false;
  private startT = 0;
  private durationSec = 3;
  private restAnchor: Vec2 | null = null;
  private minX = Infinity;
  private maxX = -Infinity;
  private minY = Infinity;
  private maxY = -Infinity;
  private scaleSum = 0;
  private wristXSum = 0;
  private wristYSum = 0;
  private count = 0;

  start(nowSec: number, durationSec = 3, restAnchor?: Vec2): void {
    this.active = true;
    this.startT = nowSec;
    this.durationSec = Math.max(0.5, durationSec);
    this.restAnchor = restAnchor ? { x: restAnchor.x, y: restAnchor.y } : null;
    this.minX = Infinity;
    this.maxX = -Infinity;
    this.minY = Infinity;
    this.maxY = -Infinity;
    this.scaleSum = 0;
    this.wristXSum = 0;
    this.wristYSum = 0;
    this.count = 0;
  }

  isActive(): boolean {
    return this.active;
  }

  /** 回傳校準完成後的結果；尚未結束時回傳 null */
  sample(obs: HandObservation, mirrorX: boolean): HandCalibration | null {
    if (!this.active) return null;
    const x = mirrorX ? 1 - obs.middleMcp2D.x : obs.middleMcp2D.x;
    const y = obs.middleMcp2D.y;
    const wx = mirrorX ? 1 - obs.wrist2D.x : obs.wrist2D.x;
    const wy = obs.wrist2D.y;
    const s = palmScale2D(obs);

    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
    this.scaleSum += s;
    this.wristXSum += wx;
    this.wristYSum += wy;
    this.count++;

    if (obs.t - this.startT < this.durationSec) return null;
    return this.finish();
  }

  finish(): HandCalibration | null {
    this.active = false;
    if (this.count === 0) return null;

    if (this.restAnchor) {
      const centerX = clamp(this.restAnchor.x, this.minX, this.maxX);
      const centerY = clamp(this.restAnchor.y, this.minY, this.maxY);
      const spanNegX = Math.max(0.015, centerX - this.minX);
      const spanPosX = Math.max(0.015, this.maxX - centerX);
      const spanNegY = Math.max(0.015, centerY - this.minY);
      const spanPosY = Math.max(0.015, this.maxY - centerY);
      return {
        centerX,
        centerY,
        halfSpanX: Math.max(0.015, (spanNegX + spanPosX) * 0.5),
        halfSpanY: Math.max(0.015, (spanNegY + spanPosY) * 0.5),
        spanNegX,
        spanPosX,
        spanNegY,
        spanPosY,
        baseScale: Math.max(0.02, this.scaleSum / this.count),
        baseWristX: this.wristXSum / this.count,
        baseWristY: this.wristYSum / this.count,
      };
    }

    const halfSpanX = Math.max(0.015, (this.maxX - this.minX) * 0.5);
    const halfSpanY = Math.max(0.015, (this.maxY - this.minY) * 0.5);
    return {
      centerX: (this.minX + this.maxX) * 0.5,
      centerY: (this.minY + this.maxY) * 0.5,
      halfSpanX,
      halfSpanY,
      baseScale: Math.max(0.02, this.scaleSum / this.count),
      baseWristX: this.wristXSum / this.count,
      baseWristY: this.wristYSum / this.count,
    };
  }
}

/** 完整手勢訊號處理核心 */
export class HandSignalProcessor {
  readonly config: HandConfig;
  calibration: HandCalibration;

  private filterX: OneEuroFilter;
  private filterY: OneEuroFilter;
  private filterPush: OneEuroFilter;
  private tremorSeparator: TremorIntentSeparator;
  private livingAnchor: LivingAnchorTracker;
  private lastT: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private lastVx = 0;
  private lastVy = 0;
  private lastAx = 0;
  private lastAy = 0;
  private kinematicCount = 0;
  private needsReanchor = false;
  private spasmClamped = false;
  private spasmCalmFrames = 0;
  private lastRejectedX = 0;
  private lastRejectedY = 0;
  private stableGesture: HandGesture = 'NEUTRAL';
  private voteWindow: HandGesture[] = [];
  private prevTriggerDown = false;
  private activeSec = 0;
  private cooldownRemainSec = 0;
  private lastOutput: HandIntent = {
    aimX: 0,
    aimY: 0,
    push: 0,
    gesture: 'NEUTRAL',
    triggerDown: false,
    triggerFresh: false,
    safety: 'OK',
    cooldownRemainSec: 0,
    rawAimX: 0,
    rawAimY: 0,
    tremorRatio: 0,
    dominantTremorHz: 0,
    intentClass: 'QUIET',
    anchorOffsetX: 0,
    anchorOffsetY: 0,
    fatigueIndex: 0,
    anchorStatus: 'STABLE',
  };

  constructor(config?: Partial<HandConfig>, calibration?: Partial<HandCalibration>) {
    this.config = { ...DEFAULT_HAND_CONFIG, ...config };
    this.calibration = {
      centerX: 0.5,
      centerY: 0.5,
      halfSpanX: 0.15,
      halfSpanY: 0.15,
      baseScale: 0.15,
      baseWristX: 0.5,
      baseWristY: 0.65,
      ...calibration,
    };
    this.filterX = new OneEuroFilter(this.config.minCutoff, this.config.beta, this.config.dCutoff);
    this.filterY = new OneEuroFilter(this.config.minCutoff, this.config.beta, this.config.dCutoff);
    this.filterPush = new OneEuroFilter(
      this.config.minCutoff,
      this.config.beta * 0.5,
      this.config.dCutoff,
    );
    this.tremorSeparator = new TremorIntentSeparator();
    this.livingAnchor = new LivingAnchorTracker();
    this.livingAnchor.reset(this.calibration);
  }

  /**
   * 無縫熱更新訊號與冪次曲線參數：直接原地更新 One-Euro Filter 與設定，不重置濾波器歷史狀態、零跳動。
   */
  hotUpdateConfig(patch: Partial<HandConfig>): void {
    Object.assign(this.config, patch);
    this.filterX.minCutoff = this.config.minCutoff;
    this.filterX.beta = this.config.beta;
    this.filterX.dCutoff = this.config.dCutoff;
    this.filterY.minCutoff = this.config.minCutoff;
    this.filterY.beta = this.config.beta;
    this.filterY.dCutoff = this.config.dCutoff;
    this.filterPush.minCutoff = this.config.minCutoff;
    this.filterPush.beta = this.config.beta * 0.5;
    this.filterPush.dCutoff = this.config.dCutoff;
  }

  setCalibration(cal: HandCalibration): void {
    this.calibration = { ...cal };
    this.resetMotionState();
  }

  resetMotionState(): void {
    this.filterX.reset();
    this.filterY.reset();
    this.filterPush.reset();
    this.tremorSeparator.reset();
    this.livingAnchor.reset(this.calibration);
    this.lastT = null;
    this.lastVx = 0;
    this.lastVy = 0;
    this.lastAx = 0;
    this.lastAy = 0;
    this.kinematicCount = 0;
    this.needsReanchor = false;
    this.spasmClamped = false;
    this.spasmCalmFrames = 0;
    this.voteWindow = [];
  }

  /** 雙閾值遲滯判定單幀候選手勢 */
  private classifyRawGesture(obs: HandObservation): HandGesture {
    const enterPinch = 0.035;
    const exitPinch = 0.048;
    const enterFist = 0.72;
    const exitFist = 0.58;

    const pIdx = obs.pinchIndexM ?? 1;
    const pMid = obs.pinchMiddleM ?? 1;
    const pRing = obs.pinchRingM ?? 1;
    const curl = obs.meanCurl ?? 0;

    if (this.stableGesture === 'PINCH' && pIdx < exitPinch) return 'PINCH';
    if (this.stableGesture === 'OPPOSE_MIDDLE' && pMid < exitPinch) return 'OPPOSE_MIDDLE';
    if (
      this.config.enableRingOpposition &&
      this.stableGesture === 'OPPOSE_RING' &&
      pRing < exitPinch
    ) {
      return 'OPPOSE_RING';
    }
    if (this.stableGesture === 'FIST' && curl > exitFist) return 'FIST';

    if (pIdx < enterPinch) return 'PINCH';
    if (pMid < enterPinch) return 'OPPOSE_MIDDLE';
    if (this.config.enableRingOpposition && pRing < enterPinch) return 'OPPOSE_RING';
    if (curl > enterFist) return 'FIST';
    if (curl < 0.35) return 'OPEN_PALM';
    return 'NEUTRAL';
  }

  /** 3 幀多數決 */
  private majorityVote(candidate: HandGesture): HandGesture {
    this.voteWindow.push(candidate);
    if (this.voteWindow.length > 3) this.voteWindow.shift();
    if (this.voteWindow.length < 3) return this.stableGesture;
    const [a, b, c] = this.voteWindow;
    if (a !== undefined && (a === b || a === c)) this.stableGesture = a;
    else if (b !== undefined && b === c) this.stableGesture = b;
    return this.stableGesture;
  }

  step(obs: HandObservation): HandIntent {
    if (
      !Number.isFinite(obs.t) ||
      !Number.isFinite(obs.confidence) ||
      !Number.isFinite(obs.middleMcp2D.x) ||
      !Number.isFinite(obs.middleMcp2D.y) ||
      !Number.isFinite(obs.wrist2D.x) ||
      !Number.isFinite(obs.wrist2D.y) ||
      !Number.isFinite(obs.indexMcp2D.x) ||
      !Number.isFinite(obs.indexMcp2D.y) ||
      !Number.isFinite(obs.pinkyMcp2D.x) ||
      !Number.isFinite(obs.pinkyMcp2D.y)
    ) {
      return this.lastOutput;
    }
    const dt = this.lastT === null ? 0 : Math.max(0, obs.t - this.lastT);

    // 1. 引擎過載冷卻檢查（Fatigue Guard）
    if (this.cooldownRemainSec > 0) {
      this.cooldownRemainSec = Math.max(0, this.cooldownRemainSec - dt);
      this.lastT = obs.t;
      this.needsReanchor = true;
      this.prevTriggerDown = false;
      this.lastOutput = {
        ...this.lastOutput,
        aimX: 0,
        aimY: 0,
        push: 0,
        triggerDown: false,
        triggerFresh: false,
        safety: this.cooldownRemainSec > 0 ? 'COOLDOWN' : 'OK',
        cooldownRemainSec: this.cooldownRemainSec,
      };
      return this.lastOutput;
    }

    // 2. 追蹤信心度守門：低於門檻凍結輸出，並標記恢復時需重錨定運動學導數
    if (obs.confidence < this.config.minConfidence) {
      this.lastT = obs.t;
      this.needsReanchor = true;
      this.spasmClamped = false;
      this.spasmCalmFrames = 0;
      this.prevTriggerDown = false;
      this.livingAnchor.step(obs.t, this.calibration.centerX, this.calibration.centerY, 'LOW_CONFIDENCE', this.calibration, 0);
      this.lastOutput = {
        ...this.lastOutput,
        triggerDown: false,
        triggerFresh: false,
        safety: 'LOW_CONFIDENCE',
      };
      return this.lastOutput;
    }

    // 3. 座標鏡像與活體非對稱包絡線重映射（-1..+1）
    const mx = this.config.mirrorX ? 1 - obs.middleMcp2D.x : obs.middleMcp2D.x;
    const my = obs.middleMcp2D.y;
    const wx = this.config.mirrorX ? 1 - obs.wrist2D.x : obs.wrist2D.x;
    const wy = obs.wrist2D.y;

    const useLivingAnchor = this.config.enableLivingAnchor !== false;
    const anchorBefore = this.livingAnchor.getState();
    const effCenterX = useLivingAnchor ? anchorBefore.effectiveCenterX : this.calibration.centerX;
    const effCenterY = useLivingAnchor ? anchorBefore.effectiveCenterY : this.calibration.centerY;

    const rawAimX = mapAxisWithBounds(
      mx,
      effCenterX,
      this.calibration.halfSpanX,
      this.calibration.spanNegX,
      this.calibration.spanPosX,
    );
    const rawAimY = mapAxisWithBounds(
      my,
      effCenterY,
      this.calibration.halfSpanY,
      this.calibration.spanNegY,
      this.calibration.spanPosY,
    );
    const scale = palmScale2D(obs);
    const rawPush = clamp(scale / this.calibration.baseScale - 1, -1, 1);

    // 4. 痙攣加速度熔斷（Jerk Limiter）＋ 遮擋恢復重錨定 ＋ 痙攣後平靜自動脫離
    let safety: SafetyStatus = 'OK';
    if (this.needsReanchor) {
      this.needsReanchor = false;
      this.lastX = rawAimX;
      this.lastY = rawAimY;
      this.lastVx = 0;
      this.lastVy = 0;
      this.lastAx = 0;
      this.lastAy = 0;
      this.kinematicCount = 1;
    } else if (this.lastT !== null && dt > 1e-4) {
      if (this.spasmClamped) {
        const localStep = Math.hypot(rawAimX - this.lastRejectedX, rawAimY - this.lastRejectedY);
        const localVx = (rawAimX - this.lastRejectedX) / dt;
        const localVy = (rawAimY - this.lastRejectedY) / dt;
        const localSpeed = Math.hypot(localVx, localVy);
        this.lastRejectedX = rawAimX;
        this.lastRejectedY = rawAimY;

        // 連續 3 幀回到平穩生理速度（或頻域分離模式下的常態震顫幅度內）才自動重錨定脫離熔斷
        const calmFrame =
          localSpeed < 2.5 || (this.config.enableIntentSeparator !== false && localStep < 0.35);
        if (calmFrame) {
          this.spasmCalmFrames++;
        } else {
          this.spasmCalmFrames = 0;
        }

        if (this.spasmCalmFrames >= 3) {
          this.spasmClamped = false;
          this.spasmCalmFrames = 0;
          this.lastX = rawAimX;
          this.lastY = rawAimY;
          this.lastVx = localVx;
          this.lastVy = localVy;
          this.lastAx = 0;
          this.lastAy = 0;
          this.kinematicCount = 2;
        } else {
          this.lastT = obs.t;
          this.prevTriggerDown = false;
          this.livingAnchor.step(obs.t, mx, my, 'SPASM_CLAMPED', this.calibration, 0);
          this.lastOutput = {
            ...this.lastOutput,
            triggerDown: false,
            triggerFresh: false,
            safety: 'SPASM_CLAMPED',
            rawAimX,
            rawAimY,
          };
          return this.lastOutput;
        }
      } else if (this.kinematicCount === 1) {
        // 第 2 幀建立真實初速度（避免非零速度冷啟動誤判為無限加速度）
        this.lastVx = (rawAimX - this.lastX) / dt;
        this.lastVy = (rawAimY - this.lastY) / dt;
        this.lastAx = 0;
        this.lastAy = 0;
        this.kinematicCount = 2;
      } else if (this.kinematicCount >= 2) {
        const stepDist = Math.hypot(rawAimX - this.lastX, rawAimY - this.lastY);
        const vx = (rawAimX - this.lastX) / dt;
        const vy = (rawAimY - this.lastY) / dt;
        const ax = (vx - this.lastVx) / dt;
        const ay = (vy - this.lastVy) / dt;
        const jerk = Math.hypot((ax - this.lastAx) / dt, (ay - this.lastAy) / dt);
        // 頻域分離啟用時，小幅週期震顫（單幀跳變 < 0.42）交由 Goertzel 抑振，僅對大幅突發跳變觸發痙攣熔斷
        const isBoundedTremor = this.config.enableIntentSeparator !== false && stepDist < 0.42;
        if (jerk > this.config.maxJerk && !isBoundedTremor) {
          this.spasmClamped = true;
          this.spasmCalmFrames = 0;
          this.lastRejectedX = rawAimX;
          this.lastRejectedY = rawAimY;
          this.lastT = obs.t;
          this.prevTriggerDown = false;
          this.livingAnchor.step(obs.t, mx, my, 'SPASM_CLAMPED', this.calibration, 0);
          this.lastOutput = {
            ...this.lastOutput,
            triggerDown: false,
            triggerFresh: false,
            safety: 'SPASM_CLAMPED',
            rawAimX,
            rawAimY,
          };
          return this.lastOutput;
        }
        this.lastVx = vx;
        this.lastVy = vy;
        this.lastAx = ax;
        this.lastAy = ay;
      } else {
        this.kinematicCount = 1;
      }
    } else if (this.lastT === null) {
      this.kinematicCount = 1;
    }

    this.lastX = rawAimX;
    this.lastY = rawAimY;
    this.lastT = obs.t;

    // 5. 比例式防代償偵測（相對校準手掌尺度 S0）
    const wristShift = Math.hypot(wx - this.calibration.baseWristX, wy - this.calibration.baseWristY);
    if (wristShift > this.config.compensationRatio * this.calibration.baseScale) {
      safety = 'COMPENSATION';
      if (this.config.trainingMode) {
        this.prevTriggerDown = false;
        this.lastOutput = {
          ...this.lastOutput,
          aimX: 0,
          aimY: 0,
          push: 0,
          triggerDown: false,
          triggerFresh: false,
          safety,
          rawAimX,
          rawAimY,
        };
        return this.lastOutput;
      }
    }

    // 6. 頻域震顫—意圖分離 + One-Euro 自適應濾波 + 死區 + 非線性曲線
    let tremorMetrics: TremorIntentMetrics | null = null;
    let cutoffScale = 1.0;
    if (this.config.enableIntentSeparator !== false) {
      tremorMetrics = this.tremorSeparator.step(rawAimX, rawAimY, obs.t);
      cutoffScale = tremorMetrics.dampingScale;
    }

    let anchorState: LivingAnchorState = anchorBefore;
    if (useLivingAnchor) {
      anchorState = this.livingAnchor.step(
        obs.t,
        mx,
        my,
        safety,
        this.calibration,
        tremorMetrics?.tremorRatio ?? 0,
      );
    }

    const fx = this.filterX.filter(rawAimX, obs.t, cutoffScale);
    const fy = this.filterY.filter(rawAimY, obs.t, cutoffScale);
    const fp = this.filterPush.filter(rawPush, obs.t);
    const aimX = applyResponseCurve(fx, this.config.deadzone, this.config.curveExp);
    const aimY = applyResponseCurve(fy, this.config.deadzone, this.config.curveExp);

    // 7. 手勢遲滯與 3 幀多數決
    const gesture = this.majorityVote(this.classifyRawGesture(obs));
    const triggerDown = gesture === 'PINCH' || gesture === 'FIST';
    const triggerFresh = triggerDown && !this.prevTriggerDown;
    this.prevTriggerDown = triggerDown;

    // 8. 連續操作疲勞累積（有操作時才累計）
    if (this.config.fatigueLimitSec > 0 && (Math.abs(aimX) > 0 || Math.abs(aimY) > 0 || triggerDown)) {
      this.activeSec += dt;
      if (this.activeSec >= this.config.fatigueLimitSec) {
        this.activeSec = 0;
        this.cooldownRemainSec = this.config.cooldownSec;
        safety = 'COOLDOWN';
      }
    }

    this.lastOutput = {
      aimX,
      aimY,
      push: fp,
      gesture,
      triggerDown,
      triggerFresh,
      safety,
      cooldownRemainSec: this.cooldownRemainSec,
      rawAimX,
      rawAimY,
      tremorRatio: tremorMetrics?.tremorRatio ?? 0,
      dominantTremorHz: tremorMetrics?.dominantFreqHz ?? 0,
      intentClass: tremorMetrics?.classification ?? 'QUIET',
      anchorOffsetX: useLivingAnchor ? anchorState.offsetX : 0,
      anchorOffsetY: useLivingAnchor ? anchorState.offsetY : 0,
      fatigueIndex: useLivingAnchor ? anchorState.fatigueIndex : 0,
      anchorStatus: useLivingAnchor ? anchorState.status : 'STABLE',
    };
    return this.lastOutput;
  }
}
