/* ───────────── 語音指令路由器與同義別名模糊比對引擎（VoiceCommandRouter — 純 ES2024，零 DOM 依賴） ─────────────
   目的：提供「零衝突、低延遲、可跨遊戲複用」的語音意圖解析核心：
   1. 零衝突分工：外部宿主遊戲透過 `registerCommands()` 註冊自家動作／技能別名表（例如 high_impact_burst -> ["釋放", "衝擊", "終極"]），
      路由器只輸出標準化事件（commandId + SELECT/ACTIVATE），絕不侵入宿主遊戲狀態機；
   2. 雙層語意路由：
      - 第 1 層（本機 <1ms 離線）：繁簡正規化、動詞意圖提取（啟用/發射=ACTIVATE、切換/換裝=SELECT）、
        精準包含＋雙連詞（Bigram）重疊＋有界編輯距離模糊比對；
      - 第 2 層（雲端語意備援標記）：僅於口語模糊／低信心時標記 `needsCloudFallback = true`，交由後端 Gemini Decision 2 判定；
   3. 安全守門不變量：正常狀態允許語音直接觸發高危技能（如「啟用黑洞」），但只要 `safety !== 'OK'` 或 `deadManLocked`，
      立即 100% 攔截所有語音觸發事件，達成痙攣零洩漏（voiceSpasmLeaks === 0）。
*/

import {
  mapLegacySafetyState,
  type ActionManifest,
  type ControlSafetyState,
} from './contracts';
import type { SafetyStatus } from './hands';

export type VoiceTriggerMode = 'SELECT' | 'ACTIVATE';

export type VoiceRouteSource =
  | 'LOCAL_EXACT'
  | 'LOCAL_FUZZY'
  | 'CLOUD_DECISION_2'
  | 'NONE';

export interface HostCommandDefinition {
  /** 外部遊戲自訂指令鍵（ASCII [A-Za-z0-9_-]{1,64}，對齊 Gemini Decision 2 choice key） */
  readonly id: string;
  readonly label: string;
  readonly aliases: readonly string[];
  readonly description?: string;
  readonly category?: string;
  readonly defaultTrigger?: VoiceTriggerMode;
  readonly cooldownSec?: number;
  readonly highImpact?: boolean;
}

export interface VoiceRouteInput {
  readonly transcript: string;
  readonly isFinal?: boolean;
  readonly timestampSec: number;
  readonly safety: SafetyStatus;
  readonly deadManLocked?: boolean;
  /** 可選：直接傳入統一 ControlSafetyState（優先於舊版 safety） */
  readonly safetyState?: ControlSafetyState;
  /** 可選：頭盔語音播報＋250ms 抗回音尾端期間為 true，立即靜音抑制避免自我觸發 */
  readonly gateAsr?: boolean;
}

export interface VoiceCommandEvent {
  readonly seq: number;
  readonly commandId: string;
  readonly label: string;
  readonly triggerMode: VoiceTriggerMode;
  readonly source: VoiceRouteSource;
  readonly confidence: number;
  readonly transcript: string;
  readonly latencyMs: number;
  readonly timestampSec: number;
  readonly highImpact: boolean;
}

export interface VoiceRouteResult {
  readonly matched: boolean;
  readonly emitted: boolean;
  readonly blockedBySafety: boolean;
  readonly blockedByAsrGate?: boolean;
  readonly deduplicated: boolean;
  readonly needsCloudFallback: boolean;
  readonly inferredTrigger: VoiceTriggerMode;
  readonly normalizedText: string;
  readonly bestCandidateId: string | null;
  readonly bestScore: number;
  readonly source: VoiceRouteSource;
  readonly event: VoiceCommandEvent | null;
}

export interface VoiceRouterOptions {
  /** 本機模糊比對直接放行門檻（預設 0.74） */
  localAcceptThreshold?: number;
  /** 本機觸發雲端備援的下限（預設 0.12，避免空白雜音無效送網） */
  cloudFallbackMinScore?: number;
  /** 預設同指令去重冷卻秒數（預設 0.75s） */
  defaultCooldownSec?: number;
  /** 允許在 interim 尚未說完時即觸發的高信心門檻（預設 0.90） */
  interimAcceptThreshold?: number;
}

const SAFE_COMMAND_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_COMMANDS = 128;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// 常見繁簡異體字對照（涵蓋機甲／太空／武器／指令常用字）
const TRAD_TO_SIMP_MAP: Readonly<Record<string, string>> = {
  啟: '启',
  開: '开',
  換: '换',
  發: '发',
  釋: '释',
  擊: '击',
  砲: '炮',
  掃: '扫',
  護: '护',
  衝: '冲',
  毀: '毁',
  導: '导',
  彈: '弹',
  電: '电',
  漿: '浆',
  軌: '轨',
  鎖: '锁',
  點: '点',
  無: '无',
  線: '线',
  機: '机',
  裝: '装',
  備: '备',
  選: '选',
  擇: '择',
  動: '动',
  滅: '灭',
  斬: '斩',
  艦: '舰',
  儀: '仪',
  脈: '脉',
  場: '场',
  雙: '双',
  連: '连',
  群: '群',
  體: '体',
  鑽: '钻',
  礦: '矿',
  牽: '牵',
  引: '引',
  號: '号',
  標: '标',
  離: '离',
  極: '极',
  渦: '涡',
  輪: '轮',
  壓: '压',
  縮: '缩',
  陣: '阵',
  列: '列',
  轟: '轰',
  貫: '贯',
  穿: '穿',
  熱: '热',
  熔: '熔',
  殼: '壳',
  核: '核',
  來: '来',
  個: '个',
  幫: '帮',
  請: '请',
  馬: '马',
  這: '这',
  將: '将',
  // 以下是接進星窯時補的
  單: '单',
  繼: '继',
  續: '续',
  關: '关',
  閉: '闭',
  轉: '转',
  變: '变',
  槍: '枪',
  鏡: '镜',
  頭: '头',
  視: '视',
  圖: '图',
  鐵: '铁',
  氣: '气',
  網: '网',
  環: '环',
  飛: '飞',
  齊: '齐',
  樁: '桩',
  獵: '猎',
  錨: '锚',
  顆: '颗',
  說: '说',
  靜: '静',
  話: '话',
  聽: '听',
  簡: '简',
  編: '编',
  碼: '码',
  螢: '萤',
  瑩: '莹',
  營: '营',
  邊: '边',
  鈕: '钮',
  復: '复',
  攝: '摄',
  準: '准',
  獲: '获',
  樣: '样',
  為: '为',
  們: '们',
  與: '与',
  還: '还',
  對: '对',
  進: '进',
  過: '过',
  時: '时',
  間: '间',
  門: '门',
  舊: '旧',
  軟: '软',
  綠: '绿',
  藍: '蓝',
  紅: '红',
  見: '见',
  觀: '观',
  載: '载',
  繞: '绕',
  濾: '滤',
};

const ACTIVATE_VERBS = [
  '启用',
  '启动',
  '开启',
  '发射',
  '释放',
  '开火',
  '使出',
  '发动',
  '召唤',
  '轰击',
  '引爆',
  'fire',
  'activate',
  'launch',
  'unleash',
  'deploy',
  'cast',
  'engage',
];

const SELECT_VERBS = [
  '切换至',
  '切换到',
  '切换成',
  '切换',
  '换成',
  '换到',
  '切到',
  '切去',
  '切回',
  '换装',
  '装备',
  '选取',
  '选择',
  '改用',
  'switch to',
  'switch',
  'select',
  'equip',
];

const FILLER_PREFIXES = [
  '请帮我',
  '帮我把',
  '帮我',
  '请把',
  '请',
  '快把',
  '把那个',
  '那个',
  '把',
  '马上',
  '立刻',
  '立即',
  '快点',
  '快',
  '给我',
  'please',
  'now',
];

const FILLER_SUFFIXES = ['吧', '一下', '出来', '起来', '模式', '武器', '武装', '技能', 'now', 'please'];

function highResNowMs(): number {
  const perf = (globalThis as unknown as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
}

/**
 * 將繁簡中文與英文語音文字正規化（小寫、繁轉簡、去除標點與多餘空白）。
 */
export function normalizeVoiceText(raw: string): string {
  if (typeof raw !== 'string') return '';
  let out = '';
  const trimmed = raw.trim().toLowerCase();
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    // 跳過中英文標點符號
    if (/[\s,，.。!！?？、;；:：'"「」『』（）()[\]【】~～\-_]/.test(ch)) {
      if (out.length > 0 && /[a-z0-9]/.test(out[out.length - 1]!) && /[a-z0-9]/.test(trimmed[i + 1] ?? '')) {
        out += ' ';
      }
      continue;
    }
    out += TRAD_TO_SIMP_MAP[ch] ?? ch;
  }
  return out.trim();
}

function stripPrefixList(text: string, list: readonly string[]): { matched: boolean; rest: string } {
  for (let i = 0; i < list.length; i += 1) {
    const token = list[i]!;
    if (text.startsWith(token)) {
      return { matched: true, rest: text.slice(token.length).trim() };
    }
  }
  return { matched: false, rest: text };
}

/**
 * 從口語句提取操作意圖（SELECT 或 ACTIVATE）與核心目標短語。
 */
export function parseVoiceIntentPhrase(
  raw: string,
  defaultTrigger: VoiceTriggerMode = 'ACTIVATE',
): { trigger: VoiceTriggerMode; targetPhrase: string; normalizedFull: string } {
  const normalizedFull = normalizeVoiceText(raw);
  let work = normalizedFull;
  let trigger: VoiceTriggerMode = defaultTrigger;

  // 反覆去除前導語氣詞（最多 3 層）
  for (let k = 0; k < 3; k += 1) {
    const r = stripPrefixList(work, FILLER_PREFIXES);
    if (!r.matched) break;
    work = r.rest;
  }

  // 解析核心動詞意圖
  const sel = stripPrefixList(work, SELECT_VERBS);
  if (sel.matched) {
    trigger = 'SELECT';
    work = sel.rest;
  } else {
    const act = stripPrefixList(work, ACTIVATE_VERBS);
    if (act.matched) {
      trigger = 'ACTIVATE';
      work = act.rest;
    } else if (SELECT_VERBS.some((v) => normalizedFull.includes(v))) {
      trigger = 'SELECT';
    } else if (ACTIVATE_VERBS.some((v) => normalizedFull.includes(v))) {
      trigger = 'ACTIVATE';
    }
  }

  // 再清一次殘餘語氣詞與尾綴
  for (let k = 0; k < 2; k += 1) {
    const r = stripPrefixList(work, FILLER_PREFIXES);
    if (!r.matched) break;
    work = r.rest;
  }
  for (let i = 0; i < FILLER_SUFFIXES.length; i += 1) {
    const suf = FILLER_SUFFIXES[i]!;
    if (work.length > suf.length + 1 && work.endsWith(suf)) {
      work = work.slice(0, work.length - suf.length).trim();
    }
  }

  return {
    trigger,
    targetPhrase: work || normalizedFull,
    normalizedFull,
  };
}

const LEV_SCRATCH_CAP = 256;
const LEV_ROW_A = new Uint8Array(LEV_SCRATCH_CAP);
const LEV_ROW_B = new Uint8Array(LEV_SCRATCH_CAP);
const BIGRAM_SET_A = new Set<string>();
const BIGRAM_SET_B = new Set<string>();

function boundedLevenshtein(a: string, b: string, maxDist = 3): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = lb + 1 <= LEV_SCRATCH_CAP ? LEV_ROW_A : new Uint8Array(lb + 1);
  let curr = lb + 1 <= LEV_SCRATCH_CAP ? LEV_ROW_B : new Uint8Array(lb + 1);
  for (let j = 0; j <= lb; j += 1) prev[j] = j;

  for (let i = 1; i <= la; i += 1) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j]! + 1;
      const ins = curr[j - 1]! + 1;
      const sub = prev[j - 1]! + cost;
      const best = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
      curr[j] = best;
      if (best < rowMin) rowMin = best;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb]!;
}

function bigramDice(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) {
    return a === b ? 1 : 0;
  }
  BIGRAM_SET_A.clear();
  BIGRAM_SET_B.clear();
  for (let i = 0; i < a.length - 1; i += 1) BIGRAM_SET_A.add(a.slice(i, i + 2));
  let inter = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    if (!BIGRAM_SET_B.has(bg)) {
      BIGRAM_SET_B.add(bg);
      if (BIGRAM_SET_A.has(bg)) inter += 1;
    }
  }
  return (2 * inter) / Math.max(1, BIGRAM_SET_A.size + BIGRAM_SET_B.size);
}

function scoreAliasMatch(targetPhrase: string, fullNorm: string, aliasNorm: string): number {
  if (!aliasNorm || !targetPhrase) return 0;
  if (targetPhrase === aliasNorm || fullNorm === aliasNorm) return 1.0;

  // 子字串直接包含（例如「启用黑洞炮」命中「黑洞」）
  if (targetPhrase.includes(aliasNorm)) {
    const coverage = aliasNorm.length / Math.max(1, targetPhrase.length);
    return Math.min(0.97, 0.85 + coverage * 0.12);
  }
  if (fullNorm.includes(aliasNorm) && aliasNorm.length >= 2) {
    const coverage = aliasNorm.length / Math.max(1, fullNorm.length);
    return Math.min(0.94, 0.82 + coverage * 0.11);
  }
  if (aliasNorm.includes(targetPhrase) && targetPhrase.length >= 2) {
    const coverage = targetPhrase.length / Math.max(1, aliasNorm.length);
    return 0.72 + coverage * 0.2;
  }

  // 有界編輯距離（容忍語音辨識 1–2 字同音或微誤）
  const maxLen = Math.max(targetPhrase.length, aliasNorm.length);
  const maxEdits = maxLen <= 3 ? 1 : 2;
  const dist = boundedLevenshtein(targetPhrase, aliasNorm, maxEdits);
  const editScore = dist <= maxEdits ? Math.max(0, 1 - dist / Math.max(2, maxLen)) * 0.88 : 0;

  // 雙連詞重疊度
  const diceScore = bigramDice(targetPhrase, aliasNorm) * 0.82;
  return editScore > diceScore ? editScore : diceScore;
}

interface CompiledCommandEntry {
  readonly def: HostCommandDefinition;
  readonly normalizedAliases: readonly string[];
}

export class VoiceCommandRouter {
  private readonly entries = new Map<string, CompiledCommandEntry>();
  private readonly lastFiredByCommand = new Map<string, number>();
  private readonly localAcceptThreshold: number;
  private readonly cloudFallbackMinScore: number;
  private readonly defaultCooldownSec: number;
  private readonly interimAcceptThreshold: number;
  private seq = 0;
  private asrGated = false;

  constructor(initialCommands: readonly HostCommandDefinition[] = [], options: VoiceRouterOptions = {}) {
    this.localAcceptThreshold = options.localAcceptThreshold ?? 0.74;
    this.cloudFallbackMinScore = options.cloudFallbackMinScore ?? 0.12;
    this.defaultCooldownSec = options.defaultCooldownSec ?? 0.75;
    this.interimAcceptThreshold = options.interimAcceptThreshold ?? 0.9;
    if (initialCommands.length > 0) {
      this.setCommands(initialCommands);
    }
  }

  /** 設定頭盔語音抗回音閘門（播放中＋250ms 尾端期間為 true） */
  setAsrGated(gated: boolean): void {
    this.asrGated = Boolean(gated);
  }

  isAsrGated(): boolean {
    return this.asrGated;
  }

  private compileCommand(raw: HostCommandDefinition): CompiledCommandEntry | null {
    if (!raw || typeof raw.id !== 'string' || !SAFE_COMMAND_ID_RE.test(raw.id) || FORBIDDEN_KEYS.has(raw.id)) {
      return null;
    }
    const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 64) : raw.id;
    const aliasSet = new Set<string>();
    const rawAliases = Array.isArray(raw.aliases) ? raw.aliases : [];
    const normLabel = normalizeVoiceText(label);
    if (normLabel) aliasSet.add(normLabel);
    for (let i = 0; i < rawAliases.length; i += 1) {
      const norm = normalizeVoiceText(rawAliases[i] ?? '');
      if (norm) aliasSet.add(norm);
    }
    if (aliasSet.size === 0) {
      aliasSet.add(normalizeVoiceText(raw.id));
    }

    const sanitizedDef: HostCommandDefinition = {
      id: raw.id,
      label,
      aliases: Array.from(new Set(rawAliases.map((a) => String(a).trim()).filter(Boolean))),
      description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 200) : undefined,
      category: typeof raw.category === 'string' ? raw.category.trim().slice(0, 32) : undefined,
      defaultTrigger: raw.defaultTrigger === 'SELECT' ? 'SELECT' : 'ACTIVATE',
      cooldownSec:
        typeof raw.cooldownSec === 'number' && Number.isFinite(raw.cooldownSec)
          ? Math.max(0.1, Math.min(10, raw.cooldownSec))
          : this.defaultCooldownSec,
      highImpact: Boolean(raw.highImpact),
    };

    return {
      def: sanitizedDef,
      normalizedAliases: Array.from(aliasSet),
    };
  }

  setCommands(commands: readonly HostCommandDefinition[]): number {
    this.entries.clear();
    const limit = Math.min(commands.length, MAX_COMMANDS);
    for (let i = 0; i < limit; i += 1) {
      const compiled = this.compileCommand(commands[i]!);
      if (compiled) {
        this.entries.set(compiled.def.id, compiled);
      }
    }
    return this.entries.size;
  }

  registerCommand(command: HostCommandDefinition): boolean {
    if (!this.entries.has(command.id) && this.entries.size >= MAX_COMMANDS) {
      return false;
    }
    const compiled = this.compileCommand(command);
    if (!compiled) return false;
    this.entries.set(compiled.def.id, compiled);
    return true;
  }

  removeCommand(id: string): boolean {
    this.lastFiredByCommand.delete(id);
    return this.entries.delete(id);
  }

  getCommands(): readonly HostCommandDefinition[] {
    return Array.from(this.entries.values(), (e) => e.def);
  }

  /**
   * 產出供後端 Gemini Decision 2 (`POST /api/decisions/voice-intent`) 使用的動態候選指令表。
   */
  buildCloudCriteria(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const { def } of this.entries.values()) {
      const aliasStr = def.aliases.slice(0, 8).join(', ');
      out[def.id] = `${def.label} (aliases: ${aliasStr})${def.description ? ` — ${def.description}` : ''}`;
    }
    return out;
  }

  /**
   * 執行本機極速語音意圖解析與痙攣安全閘門。
   * 規則：正常狀態允許直接觸發高危技能；痙攣保護或失焦看門狗鎖定時 100% 攔截。
   */
  routeLocal(input: VoiceRouteInput): VoiceRouteResult {
    const t0 = highResNowMs();
    const parsed = parseVoiceIntentPhrase(input.transcript);
    const resolvedSafety = input.safetyState ?? mapLegacySafetyState(input.safety, Boolean(input.deadManLocked));
    const blockedBySafety = resolvedSafety !== 'ACTIVE';
    const blockedByAsrGate = this.asrGated || Boolean(input.gateAsr);

    if (blockedBySafety || blockedByAsrGate) {
      return {
        matched: false,
        emitted: false,
        blockedBySafety,
        blockedByAsrGate,
        deduplicated: false,
        needsCloudFallback: false,
        inferredTrigger: parsed.trigger,
        normalizedText: parsed.normalizedFull,
        bestCandidateId: null,
        bestScore: 0,
        source: 'NONE',
        event: null,
      };
    }

    if (!parsed.normalizedFull || this.entries.size === 0) {
      return {
        matched: false,
        emitted: false,
        blockedBySafety: false,
        deduplicated: false,
        needsCloudFallback: false,
        inferredTrigger: parsed.trigger,
        normalizedText: parsed.normalizedFull,
        bestCandidateId: null,
        bestScore: 0,
        source: 'NONE',
        event: null,
      };
    }

    let bestEntry: CompiledCommandEntry | null = null;
    let bestScore = 0;
    let secondBestScore = 0;

    for (const entry of this.entries.values()) {
      let entryScore = 0;
      for (let i = 0; i < entry.normalizedAliases.length; i += 1) {
        const s = scoreAliasMatch(parsed.targetPhrase, parsed.normalizedFull, entry.normalizedAliases[i]!);
        if (s > entryScore) entryScore = s;
      }
      if (entryScore > bestScore) {
        secondBestScore = bestScore;
        bestScore = entryScore;
        bestEntry = entry;
      } else if (entryScore > secondBestScore) {
        secondBestScore = entryScore;
      }
    }

    const isFinal = input.isFinal !== false;
    const acceptThreshold = isFinal ? this.localAcceptThreshold : this.interimAcceptThreshold;
    const marginOk = bestScore >= 0.96 || bestScore - secondBestScore >= 0.08;

    if (bestEntry && bestScore >= acceptThreshold && marginOk) {
      const cooldown = bestEntry.def.cooldownSec ?? this.defaultCooldownSec;
      const prevTs = this.lastFiredByCommand.get(bestEntry.def.id);
      if (prevTs !== undefined && input.timestampSec - prevTs < cooldown) {
        return {
          matched: true,
          emitted: false,
          blockedBySafety: false,
          deduplicated: true,
          needsCloudFallback: false,
          inferredTrigger: parsed.trigger,
          normalizedText: parsed.normalizedFull,
          bestCandidateId: bestEntry.def.id,
          bestScore,
          source: bestScore >= 0.96 ? 'LOCAL_EXACT' : 'LOCAL_FUZZY',
          event: null,
        };
      }

      this.lastFiredByCommand.set(bestEntry.def.id, input.timestampSec);
      this.seq += 1;
      const source: VoiceRouteSource = bestScore >= 0.96 ? 'LOCAL_EXACT' : 'LOCAL_FUZZY';
      const triggerMode: VoiceTriggerMode =
        parsed.normalizedFull === parsed.targetPhrase
          ? bestEntry.def.defaultTrigger ?? 'ACTIVATE'
          : parsed.trigger;

      const event: VoiceCommandEvent = {
        seq: this.seq,
        commandId: bestEntry.def.id,
        label: bestEntry.def.label,
        triggerMode,
        source,
        confidence: bestScore,
        transcript: input.transcript.trim(),
        latencyMs: Math.max(0.01, highResNowMs() - t0),
        timestampSec: input.timestampSec,
        highImpact: Boolean(bestEntry.def.highImpact),
      };

      return {
        matched: true,
        emitted: true,
        blockedBySafety: false,
        deduplicated: false,
        needsCloudFallback: false,
        inferredTrigger: triggerMode,
        normalizedText: parsed.normalizedFull,
        bestCandidateId: bestEntry.def.id,
        bestScore,
        source,
        event,
      };
    }

    const needsCloudFallback =
      isFinal &&
      parsed.normalizedFull.length >= 2 &&
      (bestScore >= this.cloudFallbackMinScore || parsed.normalizedFull.length >= 4);

    return {
      matched: false,
      emitted: false,
      blockedBySafety: false,
      deduplicated: false,
      needsCloudFallback,
      inferredTrigger: parsed.trigger,
      normalizedText: parsed.normalizedFull,
      bestCandidateId: bestEntry?.def.id ?? null,
      bestScore,
      source: 'NONE',
      event: null,
    };
  }

  /**
   * 接受後端 Gemini Decision 2 雲端語意備援結果，並再次通過痙攣安全閘門與防重冷卻。
   */
  commitCloudDecision(params: {
    commandId: string | null;
    triggerMode: VoiceTriggerMode;
    confidence: number;
    transcript: string;
    latencyMs: number;
    timestampSec: number;
    safety: SafetyStatus;
    deadManLocked?: boolean;
    safetyState?: ControlSafetyState;
    gateAsr?: boolean;
    minConfidence?: number;
  }): VoiceRouteResult {
    const resolvedSafety = params.safetyState ?? mapLegacySafetyState(params.safety, Boolean(params.deadManLocked));
    const blockedBySafety = resolvedSafety !== 'ACTIVE';
    const blockedByAsrGate = this.asrGated || Boolean(params.gateAsr);
    const normalizedText = normalizeVoiceText(params.transcript);
    if (blockedBySafety || blockedByAsrGate) {
      return {
        matched: false,
        emitted: false,
        blockedBySafety,
        blockedByAsrGate,
        deduplicated: false,
        needsCloudFallback: false,
        inferredTrigger: params.triggerMode,
        normalizedText,
        bestCandidateId: null,
        bestScore: 0,
        source: 'NONE',
        event: null,
      };
    }

    const minConf = params.minConfidence ?? 0.52;
    const entry = params.commandId ? this.entries.get(params.commandId) ?? null : null;
    if (!entry || !Number.isFinite(params.confidence) || params.confidence < minConf) {
      return {
        matched: false,
        emitted: false,
        blockedBySafety: false,
        deduplicated: false,
        needsCloudFallback: false,
        inferredTrigger: params.triggerMode,
        normalizedText,
        bestCandidateId: entry?.def.id ?? null,
        bestScore: Number.isFinite(params.confidence) ? params.confidence : 0,
        source: 'NONE',
        event: null,
      };
    }

    const cooldown = entry.def.cooldownSec ?? this.defaultCooldownSec;
    const prevTs = this.lastFiredByCommand.get(entry.def.id);
    if (prevTs !== undefined && params.timestampSec - prevTs < cooldown) {
      return {
        matched: true,
        emitted: false,
        blockedBySafety: false,
        deduplicated: true,
        needsCloudFallback: false,
        inferredTrigger: params.triggerMode,
        normalizedText,
        bestCandidateId: entry.def.id,
        bestScore: params.confidence,
        source: 'CLOUD_DECISION_2',
        event: null,
      };
    }

    this.lastFiredByCommand.set(entry.def.id, params.timestampSec);
    this.seq += 1;
    const event: VoiceCommandEvent = {
      seq: this.seq,
      commandId: entry.def.id,
      label: entry.def.label,
      triggerMode: params.triggerMode,
      source: 'CLOUD_DECISION_2',
      confidence: params.confidence,
      transcript: params.transcript.trim(),
      latencyMs: Math.max(0, params.latencyMs),
      timestampSec: params.timestampSec,
      highImpact: Boolean(entry.def.highImpact),
    };

    return {
      matched: true,
      emitted: true,
      blockedBySafety: false,
      deduplicated: false,
      needsCloudFallback: false,
      inferredTrigger: params.triggerMode,
      normalizedText,
      bestCandidateId: entry.def.id,
      bestScore: params.confidence,
      source: 'CLOUD_DECISION_2',
      event,
    };
  }

  resetCooldowns(): void {
    this.lastFiredByCommand.clear();
  }
}

/**
 * 純資料驅動：由宿主提供之 ActionManifest 動態建置語音指令集（零硬編碼武器）。
 */
export function buildVoiceCommandsFromActionManifest(
  manifest: ActionManifest,
): HostCommandDefinition[] {
  if (!manifest || !Array.isArray(manifest.actions)) return [];
  const out: HostCommandDefinition[] = [];
  for (let i = 0; i < manifest.actions.length; i += 1) {
    const act = manifest.actions[i];
    if (!act) continue;
    const label = act.label?.trim() || act.id;
    const aliases = Array.from(
      new Set([label, ...(Array.isArray(act.voiceAliases) ? act.voiceAliases : [])].map((s) => s.trim()).filter(Boolean)),
    );
    out.push({
      id: act.id,
      label,
      aliases: aliases.length > 0 ? aliases : [act.id],
      description: act.description,
      category: act.role,
      defaultTrigger: 'ACTIVATE',
      cooldownSec: Math.max(0.1, Math.min(10, act.cooldownMs / 1000)),
      highImpact: act.requiresSafetyLatch || act.role === 'SUPER_ARM',
    });
  }
  return out;
}
