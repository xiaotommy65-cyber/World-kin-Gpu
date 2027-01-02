/* ───────────── Worldkiln (星窯) 共享控制契約與臨床安全鎖不變量（純 ES2024，零 DOM 依賴） ─────────────
   目的：作為 src/sim/ 與 src/sdk/ 的單一跨模組契約：
   1. 嚴格資料驅動（Data-Driven Only）：所有動作與語音別名皆由宿主遊戲提供 ActionManifest，
      核心引擎永不硬編碼任何工作台示範武器；
   2. 臨床安全硬鎖（Hard Invariant #3）：凡 safetyState !== 'ACTIVE'，
      強制將 analogValue=0、triggerPulse=false、aimDelta=[0,0,0]、magnetismTargetId=null、
      voiceTriggeredActionId=null、superArmPermitted=false，且清空非 P0 語音播報；
   3. 離線優先＋選配 BYOK 契約（Offline-First + Optional BYOK）：預設 mode='offline'（零網路請求、免金鑰）。
*/

import type { SafetyStatus } from './hands';

/** 統一臨床安全狀態機（取代分散布林旗標，所有下游模組共用同一判準） */
export type ControlSafetyState =
  | 'ACTIVE'
  | 'DEGRADED_CONF'
  | 'SPASM_CLAMPED'
  | 'DEAD_MAN_OPEN';

/** 雙手／通用擠壓連段手勢階段（正交解耦：位移鎖定 PULL_LOCK 與卷曲擠壓 ANALOG_SQUEEZE 獨立） */
export type GesturePhase =
  | 'IDLE'
  | 'PULL_LOCK'
  | 'ANALOG_SQUEEZE'
  | 'CRUSH_TRIGGER'
  | 'COOLDOWN';

export type ActionRole =
  | 'PRIMARY'
  | 'SECONDARY'
  | 'UTILITY'
  | 'DEFENSE'
  | 'SUPER_ARM'
  | 'COMBO'
  | 'MOVEMENT';

export type ActionHand = 'LEFT' | 'RIGHT' | 'EITHER' | 'BOTH';

/** 宿主遊戲宣告之單一動作定義（完全資料驅動，零硬編碼） */
export interface ActionDefinition {
  readonly id: string;
  readonly label?: string;
  readonly description?: string;
  readonly role: ActionRole;
  readonly hand: ActionHand;
  /** 是否支援 0..1 連續類比擠壓輸入 */
  readonly analog: boolean;
  /** 高危／毀星級動作是否需要明確安全鎖（雙手鎖定或非痙攣驗證） */
  readonly requiresSafetyLatch: boolean;
  readonly cooldownMs: number;
  readonly voiceAliases: readonly string[];
}

/** 宿主定義之連段綁定（將拉取鎖定＋擠壓壓碎映射至任意宿主 actionId） */
export interface ComboBinding {
  readonly id: string;
  readonly actionId: string;
  readonly hand?: ActionHand;
  /** 觸發 PULL_LOCK 所需之質心標準差位移門檻（預設 >= 4.0σ） */
  readonly pullSigmaThreshold?: number;
  /** 進入 ANALOG_SQUEEZE 所需之最小手指捲曲度（0..1，預設 0.25） */
  readonly squeezeStartCurl?: number;
  /** 觸發 CRUSH_TRIGGER 所需之捲曲度門檻（0..1，預設 0.84） */
  readonly crushCurlThreshold?: number;
  /** 釋放重新武裝所需之張掌上限（OPEN_PALM，預設 <= 0.22） */
  readonly releaseOpenPalmMaxCurl?: number;
  readonly cooldownMs?: number;
}

/** 宿主遊戲提供給核心引擎之完整動作清單（取代任何硬編碼武器表） */
export interface ActionManifest {
  readonly schemaVersion: 1;
  readonly hostId: string;
  readonly actions: readonly ActionDefinition[];
  readonly comboBindings: readonly ComboBinding[];
}

/** 每幀標準化控制意圖快照（供星窯或任意宿主遊戲消費） */
export interface NormalizedControlIntent {
  readonly safetyState: ControlSafetyState;
  readonly phase: GesturePhase;
  readonly activeActionId: string | null;
  /** 連續擠壓／蓄力張力（0..1），非 ACTIVE 狀態恆為 0 */
  readonly analogValue: number;
  /** 單幀離散觸發脈衝，非 ACTIVE 狀態恆為 false */
  readonly triggerPulse: boolean;
  /** 標準化三軸瞄準／姿態增量 [dx, dy, dz]，非 ACTIVE 狀態恆為 [0, 0, 0] */
  readonly aimDelta: readonly [number, number, number];
  /** 空間磁吸鎖定目標 ID，非 ACTIVE 狀態恆為 null */
  readonly magnetismTargetId: string | null;
  /** 本幀由語音路由器觸發之動作 ID，非 ACTIVE 狀態恆為 null */
  readonly voiceTriggeredActionId: string | null;
  /** 高危超武是否獲准擊發，非 ACTIVE 狀態恆為 false */
  readonly superArmPermitted: boolean;
}

export type VoiceCalloutPriority = 'P0_SAFETY' | 'P1_TACTICAL' | 'P2_FLAVOR';

/** 頭盔無線電語音播報事件契約（3 級優先佇列＋過期丟棄＋抗回音閘控） */
export interface VoiceCalloutEvent {
  readonly id: string;
  readonly priority: VoiceCalloutPriority;
  readonly cueId: string;
  readonly text: string;
  readonly locale: string;
  readonly createdAtMs: number;
  readonly maxStalenessMs: number;
  readonly interruptible: boolean;
}

export type ByokMode = 'offline' | 'proxy' | 'byok_direct';

/** 離線優先＋選配代理／BYOK 程式化設定契約（預設全離線、零網路呼叫、免金鑰） */
export interface OptionalByokConfig {
  readonly mode: ByokMode;
  readonly proxyBaseUrl?: string;
  readonly userApiKey?: string;
  readonly enableDecisionModel: boolean;
  readonly enableCloudTts: boolean;
}

export const DEFAULT_BYOK_CONFIG: Readonly<OptionalByokConfig> = Object.freeze({
  mode: 'offline',
  enableDecisionModel: false,
  enableCloudTts: false,
});

const ZERO_AIM_DELTA: readonly [number, number, number] = Object.freeze([0, 0, 0]);

/**
 * 將舊版 SafetyStatus 與失能看門狗布林映射為統一的 ControlSafetyState。
 */
export function mapLegacySafetyState(
  safety: SafetyStatus | ControlSafetyState,
  deadManLocked = false,
): ControlSafetyState {
  if (deadManLocked || safety === 'DEAD_MAN_OPEN') return 'DEAD_MAN_OPEN';
  if (safety === 'SPASM_CLAMPED') return 'SPASM_CLAMPED';
  if (safety === 'LOW_CONFIDENCE' || safety === 'DEGRADED_CONF') return 'DEGRADED_CONF';
  if (safety === 'COOLDOWN' || safety === 'COMPENSATION') return 'DEGRADED_CONF';
  return 'ACTIVE';
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function finiteOrZero(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

/**
 * 強制執行 Hard Invariant #3（臨床安全硬鎖）：
 * 凡 safetyState !== 'ACTIVE'，所有輸出歸零且拒絕任何觸發／磁吸／語音／超武授權。
 */
export function enforceSafetyLock(intent: NormalizedControlIntent): NormalizedControlIntent {
  if (intent.safetyState !== 'ACTIVE') {
    return {
      safetyState: intent.safetyState,
      phase: 'IDLE',
      activeActionId: null,
      analogValue: 0,
      triggerPulse: false,
      aimDelta: ZERO_AIM_DELTA,
      magnetismTargetId: null,
      voiceTriggeredActionId: null,
      superArmPermitted: false,
    };
  }
  return {
    safetyState: 'ACTIVE',
    phase: intent.phase,
    activeActionId: intent.activeActionId,
    analogValue: clamp01(intent.analogValue),
    triggerPulse: Boolean(intent.triggerPulse),
    aimDelta: [
      finiteOrZero(intent.aimDelta[0]),
      finiteOrZero(intent.aimDelta[1]),
      finiteOrZero(intent.aimDelta[2]),
    ],
    magnetismTargetId: intent.magnetismTargetId,
    voiceTriggeredActionId: intent.voiceTriggeredActionId,
    superArmPermitted: Boolean(intent.superArmPermitted),
  };
}

export function createIdleControlIntent(
  safetyState: ControlSafetyState = 'ACTIVE',
): NormalizedControlIntent {
  return enforceSafetyLock({
    safetyState,
    phase: 'IDLE',
    activeActionId: null,
    analogValue: 0,
    triggerPulse: false,
    aimDelta: ZERO_AIM_DELTA,
    magnetismTargetId: null,
    voiceTriggeredActionId: null,
    superArmPermitted: false,
  });
}

export function isControlSafetyActive(state: ControlSafetyState): boolean {
  return state === 'ACTIVE';
}
