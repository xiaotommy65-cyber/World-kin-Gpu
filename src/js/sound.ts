/* ───────────── 音效 ─────────────
   SoundManager.play(name)：優先使用 ./sfx/<name>.ogg（或 .m4a），缺檔、壞檔就用程序化合成；
   兩種來源最後都是 AudioBuffer，播放時統一套用 ±8% 隨機 playbackRate。 */
import { Q, TUNE } from './core';
import { assets, bytes } from './assets';
import { gate, line, soft } from './line';
import { music } from './music';
import { SR, synth } from './synth';
import { ALERT, BALANCE, LEAN, LOOPS, TAKES } from '../data/sounds';

// 這個瀏覽器先試哪種音檔：舊款 iPhone 讀不了 ogg
export const oggFirst = !!new Audio().canPlayType('audio/ogg; codecs="vorbis"');
// 錄音檔變速太多會像塑膠玩具：0.7–1.42 倍照原樣，再遠就慢慢收住，最多到 0.58 與 1.73 倍
const tame = (r: number) => {
  const x = Math.log(r),
    a = Math.abs(x);
  return a <= 0.35 ? r : Math.exp(Math.sign(x) * (0.35 + 0.2 * Math.tanh((a - 0.35) / 0.2)));
};
// 一次只解一顆，開場才不會搶走處理器
let decoding: Promise<any> = Promise.resolve();
assets.kind<AudioBuffer>('sound', {
  async open(url, { fix }) {
    const raw = await bytes(url),
      job = decoding.then(() => new OfflineAudioContext(1, 1, SR).decodeAudioData(raw));
    decoding = job.catch(() => {});
    const b = await job;
    return fix ? fix(b) : b;
  },
});
/* 立體音效：聲音放在鏡頭座標的某個方向（耳機聽得出左右、前後、上下），鏡頭轉動時跟著移。
   低音不走立體、只稍微偏左右，錄音才不會變薄；HRTF 比較耗處理器，同時最多幾個看 line.spatial，其餘只分左右。 */
interface P3 {
  x: number;
  y: number;
  z: number;
}
interface Ear {
  position: P3;
  quaternion: { x: number; y: number; z: number; w: number };
}
/** 正在播的一聲。沒播成的（還沒解鎖、讓位）只有前三項 */
interface Voice {
  rate: number;
  idle?: boolean;
  stop(f?: number): void;
  move?(w: P3): void;
  vol?(v: number): void;
  set?(k: number): void;
}
const CROSS = 180, // 低於這個頻率只分左右（Hz）
  LIFT = 1.12, // 定位後會小聲一點，補回來
  HALL = 2.6; // 殘響多久才散（秒）
/** 左右的位置：剛開始直接擺好，之後滑過去。每幀直接跳一格，低音會一路啪啪響 */
const slider = (c: BaseAudioContext, p: AudioParam) => {
  let was = NaN;
  return (v: number) => {
    if (Math.abs(v - was) < 0.004) return;
    if (was !== was) p.value = v;
    else soft(p, v, c.currentTime, 0.025);
    was = v;
  };
};
/** 渲染座標的一點 → 鏡頭座標的方向。畫面上的左右拉開一些，否則鏡頭前的東西全擠在正中間 */
export function heading(ear: Ear, at: P3): [number, number, number] {
  const { x: a, y: b, z: c, w } = ear.quaternion,
    x = at.x - ear.position.x,
    y = at.y - ear.position.y,
    z = at.z - ear.position.z,
    // 用相反的旋轉轉回鏡頭座標
    p = 2 * (c * y - b * z),
    q = 2 * (a * z - c * x),
    r = 2 * (b * x - a * y),
    X = (x + w * p + c * q - b * r) * 1.7,
    Y = y + w * q + a * r - c * p,
    Z = z + w * r + b * p - a * q,
    l = Math.hypot(X, Y, Z);
  return l > 1e-6 ? [X / l, Y / l, Z / l] : [0, 0, -1];
}
export class SoundManager {
  declare dir: string;
  declare buffers: any;
  declare source: any;
  declare log: any[];
  declare live: any[];
  declare turn: Record<string, number>;
  declare turned: Record<string, { of: AudioBuffer; b: AudioBuffer }>;
  declare muted: boolean;
  declare paused: boolean;
  declare ctx: any;
  declare ready: Promise<void>;
  declare master: any;
  declare clean: any;
  declare out: GainNode; // 最後一關：暫停、切到背景時淡出
  hall: { to: GainNode; cv: ConvolverNode; on: boolean; till: number } | null = null;
  away = false; // 切到別的 App
  declare lines: any;
  declare ear: Ear | null;
  declare hush: number; // duck() 到什麼時候才放開
  space = true; // 設定裡的「立體音效」
  static NAMES = [
    'laser',
    'missile',
    'asteroid',
    'antimatter',
    'blackhole',
    'rise',
    'collapse',
    'jump',
    'shutter',
    'morph',
    'blade',
    'wind',
    'dash',
    'boost',
    'rack',
    'bolt',
    'warn',
    'shield',
    'rod',
    'cutter',
    'freeze',
    'gatling',
    'quake',
    'erupt',
    'flare',
    'drone',
    'siren',
    'charge',
    'burst',
  ];
  // 只有錄音、沒有合成版的專屬音效；沒載到就由呼叫的地方拿別的音效頂替（見 own）
  static EXTRA = [
    'lance_charge',
    'lance_lock_1',
    'lance_lock_2',
    'lance_lock_3',
    'lance_throw',
    'lance_blast',
    'lance_charge_overdrive',
    'lance_squeeze',
    'lance_pierce',
    'lance_drill',
    'lance_catch',
    'collapse_antimatter',
    'collapse_blackhole',
    'collapse_shatter',
    'flag_cannon',
    'flag_sink',
    'moon_break',
    'moon_impact',
    'storm_thunder',
    'ice_crack',
    'tidal_wave',
    'crystal_chime',
    'city_blackout',
    'fleet_warp',
    'shield_deploy',
    'ui_click',
    'ui_confirm',
    'ui_cancel',
    'ui_wheel',
    'ui_panel_open',
    'ui_panel_close',
    'ui_map_scan',
    'ui_map_select',
    'ui_feat',
    'ui_hover',
    'ui_error',
    'ui_toggle',
    'fist_grab',
    'fist_squeeze',
    'fist_crush',
    'fist_charge',
    'fist_hit',
    'fist_blowout',
    'fist_tear',
    'metal_hit_light',
    'metal_hit_heavy',
    'metal_groan',
  ];
  constructor(dir = './sfx/') {
    this.dir = dir;
    this.buffers = {};
    this.source = {};
    this.log = [];
    this.live = [];
    this.turned = {};
    this.turn = {};
    this.muted = this.paused = false;
    this.hush = 0;
    this.ctx = this.ear = null;
    this.ready = this._prepare();
  }
  async _prepare() {
    if (!window.OfflineAudioContext) return;
    const files = this._files().then(got => {
      for (const n in got) {
        this.buffers[n] = got[n];
        this.source[n] = 'file';
      }
    });
    // 先等錄音，缺的才合成；網路太慢就先合成頂著，錄音到了再換上。一次只算兩顆，開場才不會搶走處理器
    // 分成 40 小段等：開場編譯著色器會卡住主執行緒，卡住的時間不能算成網路慢
    let got = false;
    files.then(() => (got = true));
    for (let i = 0; i < 40 && !got; i++) await new Promise(r => setTimeout(r, 100));
    const todo = [...SoundManager.NAMES],
      lane = async () => {
        for (let n; (n = todo.shift());) if (!this.buffers[n]) await this._synth(n);
      };
    await Promise.all([lane(), lane()]);
    await files;
  }
  /** 額外的合成音（name → 算出來的函式）：用到才算。已經有錄音的跳過 */
  async make(set: Record<string, () => Promise<AudioBuffer>>) {
    if (!window.OfflineAudioContext) return;
    for (const n in set) if (!this.source[n]) await this._synth(n, set[n]);
  }
  async _synth(n: string, build: () => Promise<any> = () => (synth as any)[n]()) {
    const b = await build();
    if (this.source[n] === 'file') return;
    let m = 1e-4;
    for (let k = 0; k < b.numberOfChannels; k++) for (const x of b.getChannelData(k)) m = Math.max(m, Math.abs(x));
    for (let k = 0; k < b.numberOfChannels; k++) {
      const d = b.getChannelData(k);
      for (let i = 0; i < d.length; i++) d[i] *= 0.86 / m;
    }
    this.buffers[n] = b;
    this.source[n] = 'synth';
  }
  // file:// 下瀏覽器禁止讀取鄰檔，會直接降級；
  // 若要在 file:// 使用自備 ogg，網址加 ?sfx=1 改走 <audio>（缺檔時瀏覽器會自行列出找不到檔案）。
  async _files() {
    const out: Record<string, any> = {},
      url = (n: string, x = 'ogg') => new URL(`${this.dir}${n}.${x}`, document.baseURI).href;
    if (location.protocol === 'file:') {
      if (Q.get('sfx') === '1')
        await Promise.all(
          SoundManager.NAMES.map(
            n =>
              new Promise<void>(r => {
                const a = new Audio();
                a.oncanplaythrough = () => {
                  out[n] = a;
                  r();
                };
                a.onerror = () => r();
                setTimeout(r, 4000);
                a.src = url(n);
              }),
          ),
        );
      return out;
    }
    await Promise.all(
      [...SoundManager.NAMES, ...SoundManager.EXTRA, ...Object.values(TAKES).flatMap(t => t.map(x => x[0]))].map(
        async n => {
          // 先抓一種格式；缺檔或解不開的，再換另一種
          assets.add(
            'sfx/' + n,
            'sound',
            (oggFirst ? ['ogg', 'm4a'] : ['m4a', 'ogg']).map(x => url(n, x)),
            LEAN[n] || LOOPS.includes(n)
              ? { fix: (b: AudioBuffer) => this._lean(n, LOOPS.includes(n) ? this._loop(b) : b) }
              : {},
          );
          const b = await assets.load('sfx/' + n);
          if (b) out[n] = b;
        },
      ),
    );
    return out;
  }
  // 循環音只留 2 秒：去掉 m4a 在頭尾多塞的空白，再把結尾 6 毫秒慢慢推到和開頭一樣高，
  // 否則每繞一圈會「喀」一聲
  _loop(b: any) {
    const N = 2 * SR,
      D = Array.from({ length: b.numberOfChannels }, (_, k) => b.getChannelData(k));
    if (b.length < N) return b;
    // 有些瀏覽器不會自動跳過編碼器開頭的 1024 個取樣，解出來就是完整的 88 格
    let i = b.length >= 90112 ? 1024 : 0;
    const end = Math.min(b.length - N, 4096);
    while (i < end && D.every(d => Math.abs(d[i]) < 1e-3)) i++;
    const r = new AudioBuffer({ numberOfChannels: D.length, length: N, sampleRate: SR });
    D.forEach((d, k) => {
      const x = d.slice(i, i + N),
        gap = 2 * x[0] - x[1] - x[N - 1]; // 接到「開頭的前一格」該有的高度，比直接等於開頭平順
      for (let j = 0; j < 256; j++) x[N - 256 + j] += (gap * (j + 1)) / 256;
      r.copyToChannel(x, k);
    });
    return r;
  }
  // 照 LEAN 重新分配高低音。循環音先接成兩圈再取後一圈，接縫才會平順
  async _lean(n: string, b: AudioBuffer) {
    const k = LEAN[n];
    if (!k) return b;
    const N = b.length,
      loop = LOOPS.includes(n),
      c = new OfflineAudioContext(2, loop ? N * 2 : N, b.sampleRate),
      s = c.createBufferSource();
    s.buffer = b;
    s.loop = loop;
    (['lowpass', 'highpass'] as const).forEach((type, i) => {
      const f = c.createBiquadFilter(),
        g = c.createGain();
      f.type = type;
      f.frequency.value = [160, 240][i];
      f.Q.value = -3.01; // 這裡的 Q 是分貝：-3 就是最平的那一種
      g.gain.value = k[i];
      s.connect(f).connect(g).connect(c.destination);
    });
    s.start();
    const out = await c.startRendering(),
      r = new AudioBuffer({ numberOfChannels: 2, length: N, sampleRate: b.sampleRate });
    let top = 0;
    const D = [0, 1].map(k => out.getChannelData(k).subarray(-N));
    for (const d of D) for (const v of d) top = Math.max(top, Math.abs(v));
    D.forEach((d, k) => r.copyToChannel(top > 0.95 ? d.map(v => (v * 0.95) / top) : d, k));
    return r;
  }
  // 這次輪到哪一版：[錄音, 音量倍率]。只取片段、循環、倒放與要對準畫面的，一律用主檔
  _take(name: string): [string, number] {
    const T = (TAKES[name] || []).filter(x => this.source[x[0]] === 'file');
    if (!T.length || this.source[name] !== 'file') return [name, 1];
    const i = (this.turn[name] = ((this.turn[name] ?? -1) + 1) % (T.length + 1));
    return i ? T[i - 1] : [name, 1];
  }
  // 倒過來放的版本，第一次用到才做
  _back(n: string) {
    const b = this.buffers[n];
    if (!(b instanceof AudioBuffer)) return b;
    if (this.turned[n]?.of !== b) {
      const r = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: b.length, sampleRate: b.sampleRate });
      for (let k = 0; k < b.numberOfChannels; k++) r.copyToChannel(b.getChannelData(k).slice().reverse(), k);
      this.turned[n] = { of: b, b: r };
    }
    return this.turned[n].b;
  }
  unlock() {
    music.unlock();
    if (!this.ctx) {
      const A = window.AudioContext || (window as any).webkitAudioContext;
      if (!A) return;
      const c = (this.ctx = new A({ latencyHint: line.hint })),
        g = (v: number) => {
          const n = c.createGain();
          n.gain.value = v;
          return n;
        };
      line.fresh();
      this.out = g(1);
      this.out.connect(c.destination);
      this.master = g(this.muted ? 0 : 0.8);
      const cp = c.createDynamicsCompressor(),
        cap = c.createDynamicsCompressor(),
        shape = c.createWaveShaper();
      cp.threshold.value = -14;
      cp.ratio.value = 5;
      cp.release.value = 0.2;
      this.master.connect(cp).connect(this.out);
      const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate);
      for (let k = 0; k < 2; k++) {
        const d = ir.getChannelData(k);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
      }
      const cv = c.createConvolver(),
        wet = g(0.22);
      cv.buffer = ir;
      cv.connect(this.master);
      this.hall = { to: wet, cv, on: false, till: 0 };
      // 錄音檔另走一條：本身就有空間感，不加殘響；只擋住疊太多聲時的破音，平常不碰它的起伏
      this.clean = g(this.muted ? 0 : 0.8);
      cap.threshold.value = -4;
      cap.knee.value = 0;
      cap.ratio.value = 20;
      cap.attack.value = 0.001;
      cap.release.value = 0.12;
      // 限幅器來不及反應的那一瞬間，用圓滑的曲線收在 0.95 以內
      shape.curve = Float32Array.from({ length: 4097 }, (_, i) => {
        const x = i / 2048 - 1,
          a = Math.abs(x) * 2;
        return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25));
      });
      this.clean.connect(cap).connect(g(0.5)).connect(shape).connect(this.out);
      // 每條各分一般與優先；優先的不會被 duck 壓下去
      const bus = (...to: any) => {
        const n = g(1);
        to.forEach((x: any) => n.connect(x));
        return n;
      };
      this.lines = {
        synth: { bus: bus(this.master, wet), prio: bus(this.master, wet) },
        file: { bus: bus(this.clean), prio: bus(this.clean) },
      };
    }
    if (this.ctx.state !== 'running') this._gate();
  }
  _gate() {
    if (this.ctx) gate(this.ctx, this.out, !this.paused && !this.away);
  }
  // 殘響只有合成音用得到，可是接著的時候，沒聲音也照算：沒人用就拔掉
  _hall(till = 0) {
    const h = this.hall;
    if (!h) return;
    h.till = Math.max(h.till, till);
    const on = this.ctx.currentTime < h.till || this.live.some(v => v.synth);
    if (on === h.on) return;
    h.on = on;
    on ? h.to.connect(h.cv) : h.to.disconnect(h.cv);
  }
  // 這台來不及補聲音：換一條備得多一點的。舊的讓它把正在響的放完再關。持續音沒辦法搬，等它停
  _swap() {
    if (this.live.some(v => v.loop)) return;
    const old = this.ctx,
      out = this.out;
    line.up();
    this.ctx = this.hall = null;
    this.live = [];
    this.unlock();
    setTimeout(() => gate(old, out, false), 3000);
    setTimeout(() => old.close(), 3200);
  }
  _can(name: any) {
    return this.buffers[name] && this.ctx && this.live.length < 26;
  }
  // 讓位：同一種聲音最多三個、全部最多十六個，滿了就把最舊的快速淡出，剛開火的聲音才不會被吃掉。
  // 同一種在 45 毫秒內重複就不再疊（疊了只會變糊），除非新的明顯更大聲。回傳 false 是這次不用播
  _room(name: any, gain: number, prio: boolean, t: number) {
    const L = this.live,
      same = L.filter(v => v.tag === name && !v.loop),
      last = same.at(-1),
      cut = (v: any) => {
        L.splice(L.indexOf(v), 1);
        v.stop(0.025);
      };
    if (!prio && last && t - last.t < 0.045 && gain < last.gain * 1.5) return false;
    if (same.length > 2) cut(same[0]);
    if (L.length >= 16) {
      const old = L.find(v => !v.loop && !v.prio);
      if (old) cut(old);
    }
    return true;
  }
  // 持續音每幀呼叫：h 是上一幀拿到的。聲音還沒解鎖或還沒載好時拿到的是空的，等能播了再補上
  hold(h: any, name: string, o: any) {
    return h && !(h.idle && this._can(name)) ? h : this.play(name, o);
  }
  // 把聲音接到輸出。有位置的走立體，其他只分左右；回傳跟著鏡頭轉的函式與拆線的函式
  // 持續音不走立體：瀏覽器的 HRTF 每換一次方向都會「嗒」一下，爆炸聲蓋得過去，低沉的嗡鳴蓋不住
  _place(g: any, out: any, at: P3 | null, pan: number, loop: boolean) {
    const c = this.ctx,
      wide = at && !loop && this.space && this.live.filter(v => v.hrtf).length < line.spatial;
    if (!wide) {
      const p = c.createStereoPanner(),
        to = slider(c, p.pan),
        aim = () => at && this.ear && to(Math.max(-1, Math.min(1, heading(this.ear, at)[0])) * 0.7);
      p.pan.value = pan;
      aim();
      g.connect(p).connect(out);
      return { hrtf: false, aim, off: () => p.disconnect() };
    }
    const lo = c.createBiquadFilter(),
      hi = c.createBiquadFilter(),
      p = c.createPanner(),
      side = c.createStereoPanner(),
      up = c.createGain(),
      to = slider(c, side.pan);
    let was = [0, 0, 0];
    const aim = () => {
      if (!this.ear) return;
      const [x, y, z] = heading(this.ear, at);
      to(x * 0.45);
      // 差不到 5 度就不動它，少換幾次方向
      if (x * was[0] + y * was[1] + z * was[2] > 0.996) return;
      was = [x, y, z];
      if (p.positionX) {
        p.positionX.value = x;
        p.positionY.value = y;
        p.positionZ.value = z;
      } else p.setPosition(x, y, z);
    };
    lo.type = 'lowpass';
    hi.type = 'highpass';
    lo.frequency.value = hi.frequency.value = CROSS;
    lo.Q.value = hi.Q.value = -3.01; // 這裡的 Q 是分貝：-3 就是最平的那一種
    p.panningModel = 'HRTF';
    p.distanceModel = 'linear';
    p.rolloffFactor = 0; // 遠近由呼叫的人用 gain 決定
    up.gain.value = -LIFT; // 兩段濾波在交界處相位相反，反過來接才不會抵消
    aim();
    g.connect(lo).connect(side).connect(out);
    g.connect(hi).connect(p).connect(up).connect(out);
    return {
      hrtf: true,
      aim,
      off() {
        side.disconnect();
        up.disconnect();
      },
    };
  }
  /** 每幀一次：鏡頭轉了，還在響的聲音跟著換方向 */
  listen(ear: Ear, space: boolean) {
    this.ear = ear;
    this.space = space;
    for (const v of this.live) v.aim();
    if (!this.ctx) return;
    this._hall();
    if (line.watch(this.ctx)) this._swap();
  }
  /** at：聲音在哪裡（渲染座標）；會動的聲音之後改回傳值的 at。沒有位置的才用 pan */
  play(
    name: string,
    {
      gain = 1,
      rate = 1,
      pan = 0,
      at = null as P3 | null,
      loop = false,
      offset = 0,
      prio = false,
      exact = false,
      dur = 0,
      back = false,
      tag = name,
    } = {},
  ): Voice {
    gain *= TUNE.vol;
    const file = this.source[name] === 'file',
      level = file ? ((BALANCE as any)[name] ?? 0.7) : 1,
      fit = (v: number) => (file && !exact ? tame(v) : v); // exact：爆點要對準畫面，照給的倍速放，不加隨機
    gain *= level;
    const jitter = exact ? 1 : 1 + (Math.random() * 2 - 1) * 0.08,
      r = fit(rate * jitter),
      [take, even] = loop || back || offset || exact || dur ? [name, 1] : this._take(name),
      b = back ? this._back(name) : this.buffers[take];
    gain *= even;
    this.log.push({ name, source: this.source[name] || 'pending', jitter });
    if (this.log.length > 300) this.log.shift();
    if (!this._can(name)) return { idle: true, rate: r, stop() {} };
    if (b instanceof HTMLAudioElement) {
      const a = b.cloneNode();
      (a as any).preservesPitch = false;
      (a as any).playbackRate = r;
      (a as any).loop = loop;
      (a as any).volume = this.muted ? 0 : Math.min(1, gain * 0.8);
      (a as any).currentTime = offset;
      (a as any).play().catch(() => {});
      return {
        rate: r,
        stop() {
          (a as any).pause();
        },
      };
    }
    const c = this.ctx;
    if (!loop && !this._room(tag, gain, prio, c.currentTime)) return { rate: r, stop() {} };
    const s = c.createBufferSource(),
      g = c.createGain(),
      spot = at && { x: at.x, y: at.y, z: at.z },
      t = c.currentTime;
    s.buffer = b;
    s.playbackRate.value = r;
    s.loop = loop;
    if (loop) {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.06);
    } else if (offset > 0 || back) {
      // 從錄音中間開始：那裡的波形不在零，留 4 毫秒爬上去才不會「啪」
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.004);
    } else g.gain.value = gain;
    s.connect(g);
    if (!file) this._hall(t + HALL + (loop ? 0 : b.duration / r));
    const p = this._place(g, this.lines[file ? 'file' : 'synth'][prio ? 'prio' : 'bus'], spot, pan, loop);
    if (dur) {
      // 收尾留 40 毫秒淡出，切斷才不會「喀」一聲
      g.gain.setValueAtTime(gain, t + Math.max(0, dur / r - 0.04));
      g.gain.linearRampToValueAtTime(0, t + dur / r);
      s.start(0, offset, dur);
    } else s.start(0, offset);
    // 重頭戲的爆炸讓配樂先退一步
    if (file && prio && !loop && gain > 0.7) music.dip();
    else if (ALERT.includes(name)) music.dip(0.55);
    const v = {
      name,
      tag,
      gain,
      loop,
      prio,
      synth: !file,
      t,
      rate: r,
      hrtf: p.hrtf,
      aim: p.aim,
      /** 會動的聲音：搬到新位置 */
      move(w: P3) {
        if (spot) ((spot.x = w.x), (spot.y = w.y), (spot.z = w.z));
      },
      vol(v: number) {
        soft(g.gain, v * level * even * TUNE.vol, c.currentTime, 0.12);
      },
      set(k: number) {
        s.playbackRate.value = fit(rate * jitter * k);
      },
      stop(f = 0.1) {
        const n = c.currentTime;
        soft(g.gain, 0, n, f / 3);
        try {
          s.stop(n + f * 2);
        } catch {}
      },
    };
    this.live.push(v);
    line.most = Math.max(line.most, this.live.length);
    line.wide = Math.max(line.wide, this.live.filter(v => v.hrtf).length);
    s.onended = () => {
      const i = this.live.indexOf(v);
      if (i >= 0) this.live.splice(i, 1);
      p.off();
    };
    return v;
  }
  // 有專屬錄音就播它，沒有就照原本的頂替方式
  own(name: string, opts: any, stand: any) {
    return this.source[name] === 'file' ? this.play(name, opts) : stand?.();
  }
  duck(sec: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.hush = t + sec;
    for (const k in this.lines) {
      const g = this.lines[k].bus.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.015, t, 0.02);
      g.setTargetAtTime(1, t + sec, 0.07);
    }
  }
  /** 大招出手：其他聲音讓 4 分貝，0.25 秒後慢慢回來。配樂自己會退（music.dip）；正在 duck 就不插手 */
  give() {
    const t = this.ctx?.currentTime;
    if (t === undefined || t < this.hush) return;
    for (const k in this.lines) {
      const g = this.lines[k].bus.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.63, t, 0.015);
      g.setTargetAtTime(1, t + 0.25, 0.15);
    }
  }
  /** 平常讓多少：麥克風開著、又是用喇叭放的時候，整個小聲一點（assist.ts） */
  base = 1;
  lull(v: number) {
    if (v === this.base) return;
    this.base = v;
    this.heed(0);
  }
  /** 有人在說話：其他聲音讓 9 分貝，說完再慢慢回來 */
  heed(sec: number, low = 0.35) {
    const t = this.ctx?.currentTime;
    if (t === undefined || t < this.hush) return;
    for (const k in this.lines)
      for (const g of [this.lines[k].bus.gain, this.lines[k].prio.gain]) {
        g.cancelScheduledValues(t);
        if (sec) g.setTargetAtTime(Math.min(low, this.base), t, 0.04);
        g.setTargetAtTime(this.base, t + sec, 0.2);
      }
  }
  pause(on: boolean) {
    this.paused = on;
    this._gate();
  }
  // 切到別的 App 時整個靜下來：主迴圈那時是停的，持續音沒人會去關
  hide(on: boolean) {
    music.hide(on);
    this.away = on;
    this._gate();
  }
  mute(on: boolean) {
    this.muted = on;
    if (this.ctx)
      for (const g of [this.master, this.clean]) g.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }
}
export const sfx = new SoundManager();
