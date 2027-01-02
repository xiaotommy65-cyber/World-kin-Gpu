/* ───────────── 聲音的輸出 ─────────────
   音效、配樂、介面音共用的三件事：
   1. 不讓波形突然跳一階（跳一階就是「啪」）：改音量、停止、暫停一律走這裡的 hold、soft、gate。
   2. 輸出要先備好多少（緩衝）：備太少，裝置一忙就來不及補而斷掉；備太多，聲音會晚到。從少的開始，量到真的斷了才加。
   3. 記下斷了幾次，給「測試這台裝置」的報告。瀏覽器的計數（playbackStats）一秒更新一次，沒有這個功能的就只能不管。 */

type Stats = { underrunEvents: number; underrunDuration: number; averageLatency: number };
export type Out = AudioContext & { playbackStats?: Stats };

/** 從 t 開始由現在的高度往下排。直接 cancelScheduledValues 的話，淡到一半會跳回淡之前的高度 */
export function hold(p: AudioParam, t: number) {
  if (p.cancelAndHoldAtTime) return void p.cancelAndHoldAtTime(t);
  const v = p.value;
  p.cancelScheduledValues(t);
  p.setValueAtTime(v, t);
}
/** 平順地靠近 v，s 秒走六成 */
export function soft(p: AudioParam, v: number, t: number, s: number) {
  hold(p, t);
  p.setTargetAtTime(v, t, s);
}

/** 馬上停掉一聲，但留 30 毫秒收尾 */
export function snip(c: BaseAudioContext, s: AudioBufferSourceNode, v: GainNode) {
  soft(v.gain, 0, c.currentTime, 0.004);
  s.stop(c.currentTime + 0.03);
}

const shutting = new WeakMap<BaseAudioContext, ReturnType<typeof setTimeout>>();
/** 開或關整條輸出。suspend() 會把波形從中間切斷，所以先淡出 30 毫秒再停；打開時從零淡入 */
export function gate(c: AudioContext, g: GainNode, on: boolean) {
  clearTimeout(shutting.get(c));
  shutting.delete(c);
  if (on) {
    soft(g.gain, 1, c.currentTime, 0.008);
    if (c.state !== 'running') c.resume()?.catch(() => {});
    return;
  }
  if (c.state !== 'running') return void c.suspend().catch(() => {});
  soft(g.gain, 0, c.currentTime, 0.006);
  shutting.set(
    c,
    setTimeout(() => c.suspend().catch(() => {}), 45),
  );
}

// 每一級要備好幾秒的聲音。觸控裝置多半是手機：核心小又常常接藍牙，從 0.02 秒開始
const TOUCH = matchMedia('(pointer: coarse)').matches,
  STEPS: (number | AudioContextLatencyCategory)[] = [TOUCH ? 0.02 : 'interactive', 0.04, 0.08],
  KEY = 'worldkiln.sound',
  WIN = 10, // 看最近幾秒
  BAD = 3; // 其中有幾秒斷過就加一級
// 上次加到第幾級。每次重開先退一級：可能只是那天接的耳機或背景程式的關係
const last = () => {
  try {
    return Math.min(STEPS.length - 1, Math.max(0, +localStorage.getItem(KEY)! || 0));
  } catch {
    return 0;
  }
};

export const line = {
  level: Math.max(0, last() - 1),
  /** 斷過的：每一段（平常是空字串，測試時是那一段的名字）斷了幾次、幾毫秒 */
  at: '',
  drops: {} as Record<string, [number, number]>,
  /** 同時最多幾聲、其中幾聲走立體 */
  most: 0,
  wide: 0,
  /** 麥克風有沒有開著：開著時藍牙耳機可能被切成通話模式。由語音那邊寫進來 */
  mic: false,
  seen: [0, 0],
  recent: [] as boolean[],
  due: 0,
  get hint() {
    return STEPS[this.level];
  },
  /** 另外開一條（介面音、整備間用）：和遊戲的音效備一樣多，才不會一個準時、一個斷斷續續 */
  open() {
    return new AudioContext({ latencyHint: this.hint });
  },
  /** 立體音效很吃處理器，來不及算時少放幾個 */
  get spatial() {
    return [8, 5, 3][this.level];
  },
  /** 新開了一條輸出，計數從零開始 */
  fresh() {
    this.seen = [0, 0];
    this.recent = [];
    this.due = performance.now() + 3000; // 剛打開的那幾秒本來就容易斷，不算
  },
  /** 每幀叫一次，一秒看一次。回傳 true 代表該換成備得多一點的輸出了 */
  watch(c: Out) {
    const now = performance.now(),
      s = c.playbackStats;
    if (!s || now < this.due || c.state !== 'running') return false;
    this.due = now + 1000;
    const n = s.underrunEvents - this.seen[0],
      ms = (s.underrunDuration - this.seen[1]) * 1000;
    this.seen = [s.underrunEvents, s.underrunDuration];
    if (n > 0) {
      const d = (this.drops[this.at] ||= [0, 0]);
      d[0] += n;
      d[1] += ms;
    }
    this.recent.push(n > 0);
    if (this.recent.length > WIN) this.recent.shift();
    return this.level < STEPS.length - 1 && this.recent.filter(Boolean).length >= BAD;
  },
  up() {
    this.level++;
    this.recent = [];
    try {
      localStorage.setItem(KEY, String(this.level));
    } catch {}
  },
  /** 報告用的一行 */
  report(c: Out | null, tune: Out | null) {
    if (!c) return '聲音：沒有打開（按過畫面才會有聲音）';
    const ms = (v: number) => (v * 1000).toFixed(0),
      s = c.playbackStats,
      D = Object.entries(this.drops);
    return (
      `聲音：${c.state === 'running' ? '' : `目前是 ${c.state}，`}取樣率 ${c.sampleRate}，備好 ${ms(c.baseLatency || 0)} ms（第 ${this.level + 1} 級），` +
      `輸出要 ${ms(s?.averageLatency || c.outputLatency || 0)} ms，同時最多 ${this.most} 聲（立體 ${this.wide}），收音${this.mic ? '開著' : '沒開'}；` +
      (!s
        ? '斷掉幾次：這個瀏覽器不提供'
        : D.length
          ? '斷掉：' + D.map(([k, [n, t]]) => `${k || '其他'} ${n} 次共 ${t.toFixed(0)} ms`).join('、')
          : '沒有斷過') +
      (tune?.playbackStats ? `；配樂斷掉 ${tune.playbackStats.underrunEvents} 次` : '')
    );
  },
};
