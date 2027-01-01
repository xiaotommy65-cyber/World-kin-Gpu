/* ───────────── 聽 ─────────────
   用瀏覽器內建的語音辨識把話變成字。它可能在裝置上算，也可能把聲音送到瀏覽器廠商的伺服器，所以開之前先問清楚（where）、先說明白。
   字變成指令是在本機比對的（src/assist/voiceCommandRouter.ts），不會送到別的地方。
   噗聲、吹氣不需要辨識文字，直接在本機聽音量與音色。 */
import { AcousticMicroTriggerSensor } from '../assist/acousticWorkletSensor';

export type EarState = '' | 'ask' | 'live' | 'no' | 'none' | 'net';
export type Where = 'local' | 'cloud' | 'none';
type Rec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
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

export const ear = {
  state: '' as EarState,
  rec: null as Rec | null,
  lang: 'zh-TW',
  local: false,
  want: false,
  tries: 0,
  timer: 0,
  /** 回話時先別聽，免得聽到自己的聲音 */
  deaf: 0,
  text: (_s: string, _final: boolean) => {},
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
    try {
      const o = { langs: [lang], processLocally: true };
      let a = await K.available?.(o);
      if ((a === 'downloadable' || a === 'downloading') && (await K.install?.(o))) a = await K.available?.(o);
      if (a === 'available') return 'local';
    } catch {}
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
    const r = (this.rec = new K());
    r.continuous = r.interimResults = true;
    r.lang = this.lang;
    if (this.local) r.processLocally = true;
    if (this.state !== 'live') this.put('ask');
    r.onstart = () => {
      this.tries = 0;
      this.put('live');
    };
    r.onresult = e => {
      if (performance.now() < this.deaf) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const s = e.results[i][0]?.transcript.trim();
        if (s) this.text(s, e.results[i].isFinal);
      }
    };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.fail('no');
      else if (e.error === 'audio-capture') this.fail('none');
      else if (e.error === 'network') this.put('net');
    };
    // 瀏覽器安靜一陣子就會自己停：只要還想聽就接著開，一直失敗就慢慢拉長間隔
    r.onend = () => {
      if (this.rec === r) this.rec = null;
      if (this.want) this.timer = +setTimeout(() => this.go(), Math.min(8000, 150 * 1.7 ** this.tries++));
    };
    try {
      r.start();
    } catch {
      this.rec = null;
    }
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
    const r = this.rec;
    this.rec = null;
    if (r) {
      r.onstart = r.onend = r.onerror = r.onresult = null;
      try {
        r.abort();
      } catch {}
    }
    this.put('');
  },
};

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
      isAsrGated: () => performance.now() < ear.deaf,
      onTrigger: e => {
        if (e.kind === 'PLOSIVE_POP') this.hit('pop');
        else if (e.kind === 'AIRFLOW_PUFF') this.hit('puff');
      },
    });
    if (!(await this.s.start())) this.on = false;
  },
};
