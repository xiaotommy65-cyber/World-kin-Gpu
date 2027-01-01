/* ───────────── 鏡頭 ─────────────
   開鏡頭、把小張畫面交給背景程式（assist-hands.worker.ts）、收回關節座標。影像只在這台裝置的記憶體裡，用完就丟。
   一次只送一張，背景算不完就跳過，所以再慢也不會拖到遊戲畫面。鏡頭被拔掉、被別的程式搶走時會自己再試。 */
import type { HandObservation } from '../assist/hands';
import { FILES } from './files';

export type CamState = '' | 'ask' | 'load' | 'live' | 'no' | 'none' | 'bad';
const RATE = 1000 / 30;
/** 相對網址轉成完整的：背景程式是從記憶體載入的，不認得相對網址 */
const at = (f: string) => new URL(FILES['assist/' + f] || 'assist/' + f, document.baseURI).href;
export const cam = {
  state: '' as CamState,
  video: document.createElement('video'),
  ms: 0,
  sway: 0, // 手機自己晃得多厲害
  stream: null as MediaStream | null,
  worker: null as Worker | null,
  busy: false,
  ready: false,
  part: 0,
  last: 0,
  run: 0,
  again: 0,
  why: '',
  /** 看到一張：沒看到手就是 null */
  see: (_o: HandObservation | null, _t: number) => {},
  note: () => {},
  put(s: CamState) {
    if (s === this.state) return;
    this.state = s;
    this.note();
  },
  async open(part: number) {
    const run = ++this.run;
    this.part = part;
    clearTimeout(this.again);
    if (!navigator.mediaDevices?.getUserMedia) return this.put('none');
    this.put('ask');
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } },
      });
    } catch (e) {
      if (run !== this.run) return;
      const n = (e as DOMException).name;
      if (n === 'NotAllowedError' || n === 'SecurityError') return this.put('no');
      this.put('none');
      this.again = +setTimeout(() => run === this.run && this.open(part), 6000); // 被別的程式佔住：等它放開
      return;
    }
    if (run !== this.run) return s.getTracks().forEach(t => t.stop());
    this.stream = s;
    s.getVideoTracks()[0]?.addEventListener('ended', () => run === this.run && this.open(this.part));
    const v = this.video;
    v.muted = v.playsInline = true;
    v.srcObject = s;
    await v.play().catch(() => {});
    if (run !== this.run) return;
    this.put('load');
    try {
      await this.brain(part);
    } catch (e) {
      if (run !== this.run) return;
      this.why = String((e as Error)?.message || e);
      this.stop();
      return this.put('bad');
    }
    if (run !== this.run) return;
    this.put('live');
    this.loop(run);
  },
  async brain(part: number) {
    if (this.worker && (this.ready || part === 2)) return void this.worker.postMessage({ go: 'part', part });
    this.worker?.terminate();
    // 先抓成文字再從記憶體開：試玩頁那種隔離的網頁，不准直接用網址開背景程式
    const src = await fetch(at('hands.js')).then(r =>
        r.ok ? r.text() : Promise.reject(Error('hands.js ' + r.status)),
      ),
      url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })),
      w = (this.worker = new Worker(url));
    await new Promise<void>((ok, no) => {
      w.onmessage = e => (e.data.ready ? ok() : no(Error(e.data.bad)));
      w.onerror = e => no(Error(e.message || 'worker'));
      w.postMessage({ go: 'init', part, js: at('vision.js'), wasm: at('vision.wasm'), model: at('hand.task') });
    }).finally(() => URL.revokeObjectURL(url));
    this.ready = part !== 2;
    this.busy = false;
    w.onmessage = e => {
      this.busy = false;
      if (e.data.ms) this.ms += (e.data.ms - this.ms) * 0.1;
      this.sway = e.data.sway || 0;
      if (this.state === 'live' && 'obs' in e.data) this.see(e.data.obs, e.data.t);
    };
  },
  loop(run: number) {
    const v = this.video as HTMLVideoElement & { requestVideoFrameCallback?: (f: () => void) => number },
      go = () => {
        if (run !== this.run || this.state !== 'live') return;
        this.shoot();
        v.requestVideoFrameCallback ? v.requestVideoFrameCallback(go) : setTimeout(go, RATE);
      };
    go();
  },
  async shoot() {
    const v = this.video,
      t = performance.now();
    if (this.busy || document.hidden || t - this.last < RATE * 0.8 || v.readyState < 2 || !v.videoWidth) return;
    this.busy = true;
    this.last = t;
    try {
      const w = 320,
        pic = await createImageBitmap(v, {
          resizeWidth: w,
          resizeHeight: Math.round((w * v.videoHeight) / v.videoWidth),
        });
      if (this.worker && this.state === 'live') this.worker.postMessage({ go: 'see', pic, t: t / 1000 }, [pic]);
      else this.busy = false;
    } catch {
      this.busy = false;
    }
  },
  use(part: number) {
    if (part === this.part || !this.state) return;
    if (this.state !== 'live' || (!this.ready && part !== 2)) {
      this.stop();
      this.open(part);
    } else this.worker?.postMessage({ go: 'part', part: (this.part = part) });
  },
  stop() {
    this.run++;
    clearTimeout(this.again);
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = this.video.srcObject = null;
    this.worker?.terminate();
    this.worker = null;
    this.ready = this.busy = false;
    this.put('');
  },
};
