/* ───────────── 聽 ─────────────
   用瀏覽器內建的語音辨識把話變成字。它可能在裝置上算，也可能把聲音送到瀏覽器廠商的伺服器，所以開之前先問清楚（where）、先說明白。
   字變成指令是在本機比對的（src/assist/voiceCommandRouter.ts），不會送到別的地方。
   用哪支麥克風由瀏覽器與系統決定，網頁選不了：Android 上多半是手機本身的，藍牙耳機的不會用到。
   也不要為了量音量另外開麥克風：藍牙耳機會因此切成通話模式，音樂變得很悶，還可能和辨識搶。有沒有聲音看辨識自己的事件。
   噗聲、吹氣不需要辨識文字，直接在本機聽音量與音色。 */
import { line } from './line';
import { AcousticMicroTriggerSensor } from '../assist/acousticWorkletSensor';

export type EarState = '' | 'ask' | 'live' | 'no' | 'none' | 'net';
export type Where = 'local' | 'cloud' | 'none';
type Rec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null;
  onsoundstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onsoundend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecKind = {
  new (): Rec;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally?: boolean }) => Promise<boolean>;
};
const kind = () =>
  ((window as unknown as Record<string, unknown>).SpeechRecognition ||
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as RecKind | undefined;

/** 有些 Chromium 沒有裝置端語音，一問 available() 整個分頁就當掉，try 擋不住。
    問之前記一筆、問完擦掉；下次打開還在，就是上次當在這裡，換瀏覽器版本前不再問。正常關掉或切到背景會先擦掉，不會誤會。
    不是正版 Chrome 或 Edge 的 Chromium（內嵌視窗、其他牌子）本來就沒有，連第一次都不問 */
type Brands = { userAgentData?: { brands: { brand: string }[] } };
const dread = {
  odd: () => {
    const b = (navigator as Navigator & Brands).userAgentData?.brands;
    return !!b && !b.some(x => /^(Google Chrome|Microsoft Edge)$/.test(x.brand));
  },
  key: 'wk.ear.ask',
  busy: false,
  was() {
    try {
      return !this.busy && localStorage.getItem(this.key) === navigator.userAgent;
    } catch {
      return false;
    }
  },
  on(v: boolean) {
    this.busy = v;
    this.mark(v);
  },
  mark(v: boolean) {
    try {
      if (v) localStorage.setItem(this.key, navigator.userAgent);
      else localStorage.removeItem(this.key);
    } catch {}
  },
};
addEventListener('pagehide', () => dread.busy && dread.mark(false));
document.addEventListener('visibilitychange', () => dread.busy && dread.mark(!document.hidden));

export const ear = {
  state: '' as EarState,
  rec: null as Rec | null,
  lang: 'zh-TW',
  local: false,
  want: false,
  tries: 0,
  timer: 0,
  /** 到這個時刻為止，喇叭還在放她的聲音：照樣聽（不然那幾秒說「開火」會沒反應），但只認得準的才算 */
  deaf: 0,
  /** 戴著耳機：喇叭的聲音不會跑進麥克風 */
  buds: false,
  echo: () => !ear.buds && performance.now() < ear.deaf,
  /** 麥克風現在真的開著（記在 line，聲音的報告也要看）、正有聲音 */
  get mic() {
    return line.mic;
  },
  set mic(v: boolean) {
    line.mic = v;
  },
  loud: false,
  /** 開始聽的時刻、上次有聲音的時刻、有聲音卻沒有字的次數、收過幾句 */
  t0: 0,
  heard: 0,
  blank: 0,
  got: 0,
  /** s 是最可能的那個，also 是它猜的其他字 */
  text: (_s: string, _final: boolean, _also: string[], _soft?: boolean) => {},
  /** 上一句真的結束了（辨識程式開始新的一句，或重新開始聽） */
  next: () => {},
  at: -1,
  last: '',
  lastT: 0,
  note: () => {},
  put(s: EarState) {
    if (s === this.state) return;
    this.state = s;
    this.note();
  },
  /** 這種語言會在哪裡辨識。能在裝置上就一定用裝置上的；語言包還沒有就順便請瀏覽器下載 */
  async where(lang: string): Promise<Where> {
    const K = kind();
    if (!K) return 'none';
    if (dread.odd() || dread.was())
      return (this.jot('不問裝置端', dread.odd() ? '這個瀏覽器沒有' : '上次一問就當掉'), 'cloud');
    dread.on(true);
    try {
      const o = { langs: [lang], processLocally: true };
      let a = await K.available?.(o);
      if ((a === 'downloadable' || a === 'downloading') && (await K.install?.(o))) a = await K.available?.(o);
      if (a === 'available') return 'local';
    } catch {
    } finally {
      dread.on(false);
    }
    return 'cloud';
  },
  open(lang: string, local: boolean) {
    this.close();
    this.lang = lang;
    this.local = local;
    this.want = true;
    this.tries = 0;
    this.go();
  },
  go() {
    const K = kind();
    clearTimeout(this.timer);
    if (!this.want || this.rec) return;
    if (!K) return this.put('none');
    this.fresh = performance.now();
    const r = (this.rec = new K());
    r.continuous = r.interimResults = true;
    r.lang = this.lang;
    r.maxAlternatives = 4;
    if (this.local) r.processLocally = true;
    if (this.state !== 'live') this.put('ask');
    let t1 = 0, // 什麼時候真的開始聽
      some = false; // 這一次有沒有聽到東西
    const noise = () => {
      if (!this.loud) (this.blank++, this.jot('有聲音'));
      this.loud = this.mic = some = true;
      this.heard = performance.now();
      this.idle = 0;
    };
    r.onaudiostart = () => {
      this.mic = true;
      this.jot('麥克風開', this.end ? `中斷了 ${Math.round(performance.now() - this.end)} 毫秒` : '');
    };
    r.onsoundstart = r.onspeechstart = noise;
    r.onsoundend = r.onspeechend = () => void (this.loud = false);
    r.onstart = () => {
      t1 = performance.now();
      this.mic = true;
      this.t0 ||= performance.now();
      this.put('live');
    };
    r.onresult = e => {
      clearTimeout(this.calm);
      this.heard = performance.now();
      this.blank = this.idle = 0;
      some = true;
      this.got++;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const fin = e.results[i].isFinal,
          [s, ...also] = Array.from(e.results[i], a => a.transcript.trim());
        if (!s) continue;
        const fresh = i !== this.at;
        if (fresh) this.next();
        this.at = i;
        // Android 有時把同一句當成兩句各送一次
        if (fin && fresh && s === this.last && performance.now() - this.lastT < 700) {
          this.jot('重複', s);
          continue;
        }
        if (fin) ((this.last = s), (this.lastT = performance.now()));
        this.jot(fin ? '整句' : '半句', s);
        this.text(s, fin, also);
        // 背景一直有爆炸聲時，辨識程式等不到安靜，就永遠不說「講完了」：字停住不變就當作講完
        if (!fin)
          this.calm = +setTimeout(() => this.rec === r && (this.jot('不等了', s), this.text(s, true, also, true)), 600);
      }
    };
    r.onerror = e => {
      this.jot('錯誤', e.error);
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.fail('no');
      else if (e.error === 'audio-capture') this.fail('none');
      else if (e.error === 'network') this.put('net');
    };
    // 瀏覽器安靜一陣子就會自己停：只要還想聽就接著開，一直失敗就慢慢拉長間隔
    r.onend = () => {
      if (this.rec === r) this.rec = null;
      this.at = -1;
      this.next();
      if (this.mic) ((this.end = performance.now()), this.jot('停了'));
      this.mic = this.loud = false;
      // 聽了一陣子才停是正常的，馬上接；一開就停代表接不穩，越接越慢，免得一直搶走聲音、讓耳機斷斷續續
      if (t1 && (performance.now() - t1 > 2500 || some)) this.tries = 0;
      this.redo.push(performance.now());
      if (this.redo.length > 60) this.redo.shift();
      if (this.want) this.timer = +setTimeout(() => this.go(), Math.min(t1 ? 1500 : 8000, 30 * 2.2 ** this.tries++));
    };
    try {
      r.start();
    } catch {
      this.rec = null;
    }
  },
  /** 耳機拔插、換了一支麥克風：舊的那次可能還抓著不見的裝置，重新接 */
  async plug(again = true) {
    const L = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) || [];
    this.buds = L.some(d => /bluetooth|藍牙|蓝牙|headset|headphone|耳機|耳机|airpods|buds|earphone/i.test(d.label));
    const r = this.rec;
    if (!again || !this.want || !r) return;
    this.rec = null;
    r.onend = r.onerror = r.onresult = r.onstart = null;
    try {
      r.abort();
    } catch {}
    this.mic = this.loud = false;
    this.timer = +setTimeout(() => this.go(), 400); // 系統切換裝置要一點時間
  },
  /** 很久沒有任何動靜：有些手機會默默斷掉又不說，重接一次 */
  watch() {
    const t = performance.now();
    const r = this.rec;
    if (!r || this.state !== 'live') return;
    // 一直都很安靜就越隔越久：25、50、100 秒
    if (t - Math.max(this.heard, this.fresh) < 25000 * 2 ** Math.min(2, this.idle)) return;
    this.idle++;
    this.fresh = t;
    this.jot('太安靜，重接');
    // 好的時候一停就會馬上接回來，只空幾十毫秒；真的斷了的收不到「停了」，才整個重來
    try {
      r.abort();
    } catch {}
    setTimeout(() => this.want && this.rec === r && this.plug(), 400);
  },
  idle: 0,
  /** 最近每次停下的時刻：看重開得多密 */
  redo: [] as number[],
  often() {
    const t = performance.now();
    return this.redo.filter(x => t - x < 60000).length;
  },
  fresh: 0,
  end: 0,
  calm: 0,
  /** 最近發生的事，只留在記憶體裡；診斷紀錄用 */
  log: [] as string[],
  jot(k: string, s = '') {
    this.log.push(`${(performance.now() / 1000).toFixed(1)} ${k}${s ? ' ' + s : ''}`);
    if (this.log.length > 400) this.log.splice(0, 100);
  },
  fail(s: EarState) {
    this.want = false;
    this.put(s);
  },
  /** 不聽了，但剛說的那句還是等它辨識完（放開說話鍵時） */
  rest() {
    this.want = false;
    clearTimeout(this.timer);
    try {
      this.rec?.stop();
    } catch {}
  },
  close() {
    this.want = false;
    clearTimeout(this.timer);
    clearTimeout(this.calm);
    const r = this.rec;
    this.rec = null;
    if (r) {
      r.onstart = r.onend = r.onerror = r.onresult = null;
      try {
        r.abort();
      } catch {}
    }
    this.mic = this.loud = false;
    this.t0 = 0;
    this.put('');
  },
};
navigator.mediaDevices?.addEventListener?.('devicechange', () => ear.plug());

/** 噗聲與吹氣：全部在本機聽 */
export const puff = {
  s: null as AcousticMicroTriggerSensor | null,
  on: false,
  hit: (_k: 'pop' | 'puff') => {},
  async set(v: boolean) {
    if (v === this.on) return;
    this.on = v;
    if (!v) {
      this.s?.destroy();
      this.s = null;
      return;
    }
    this.s = new AcousticMicroTriggerSensor({
      isAsrGated: () => ear.echo(),
      onTrigger: e => {
        if (e.kind === 'PLOSIVE_POP') this.hit('pop');
        else if (e.kind === 'AIRFLOW_PUFF') this.hit('puff');
      },
    });
    if (!(await this.s.start())) this.on = false;
  },
};
