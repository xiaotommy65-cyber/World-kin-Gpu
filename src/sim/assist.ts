/* ───────────── 不碰螢幕：游標與按下的規則 ─────────────
   鏡頭看到的手 → 畫面上的游標（-1…1）→ 停夠久或做出手勢就算按下。不碰瀏覽器，測試直接餵座標。
   濾手抖、跟著垂下的手走，用的是 src/assist/ 那套（使用者自己做的 Sidecar Assist SDK）；
   「突然抽動要停手」是這裡補的：原本看單獨一幀跳多遠，每秒拍越多張就越不容易觸發，改成看 0.12 秒內總共移動多少。 */
import { HandSignalProcessor, palmScale2D, type HandObservation } from '../assist/hands';

export interface Reach {
  x: number;
  y: number;
  sx: number;
  sy: number;
}
/** 還沒校準時：手在畫面裡左右各動 16%、上下各動 13% 就能走完整個螢幕 */
export const REACH: Reach = { x: 0.5, y: 0.5, sx: 0.16, sy: 0.13 };
export interface CareOpts {
  steady: boolean;
  /** 手機拿在手上：濾得重一點 */
  held?: boolean;
  spasm: boolean;
  drift: boolean;
  /** 放大倍率：越大，動一點點就走越遠 */
  reach: number;
}

/** 手機自己晃：比對前後兩張畫面的背景，背景一起往哪跑，就是手機往反方向動了多少。
   只看手以外的格子，而且要過半的格子說法一致才算數；手在動、背景沒動時是零。單位和手的座標一樣（0…1，原始方向） */
export class Sway {
  static R = 4; // 每格 9×9
  static FAR = 9; // 前後兩張最多找幾格遠
  static LEAK = 2.5; // 慢慢轉手機是故意的，幾秒內就忘掉
  /** 背景累積跑了多少 */
  x = 0;
  y = 0;
  /** 晃得多厲害：每秒移動幾成畫面 */
  rate = 0;
  private old: Uint8Array | null = null; // 比對用的那一張。拍得快時每張只差一點點，和上一張比會看不出來，所以隔一段才換
  private from = 0;
  private d = [0, 0];
  private t = 0;
  reset() {
    this.old = null;
    this.x = this.y = this.rate = 0;
  }
  /** hand：手的中心與大小，那一帶不看 */
  step(g: Uint8Array, W: number, H: number, t: number, hand: { x: number; y: number; r: number } | null) {
    const a = this.old,
      dt = t - this.t;
    this.t = t;
    if (!a || a.length !== g.length || dt <= 0 || dt > 1.5) return this.key(g, t);
    const R = Sway.R,
      F = Sway.FAR,
      e = R + F,
      got: [number, number][] = [];
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 6; i++) {
        const cx = Math.round(e + ((W - 1 - 2 * e) * i) / 5),
          cy = Math.round(e + ((H - 1 - 2 * e) * j) / 4);
        if (hand && Math.abs(cx / W - hand.x) < hand.r && Math.abs(cy / H - hand.y) < hand.r * 1.3) continue;
        const d = this.find(a, g, W, cx, cy);
        if (d) got.push(d);
      }
    if (got.length < 4) return (this.key(g, t), this.rest(dt, 0));
    const mid = (k: 0 | 1) => got.map(d => d[k]).sort((p, q) => p - q)[got.length >> 1],
      mx = mid(0),
      my = mid(1),
      near = got.filter(d => Math.hypot(d[0] - mx, d[1] - my) < 1.2).length,
      far = Math.hypot(mx, my);
    if (near < got.length * 0.5) return (this.key(g, t), this.rest(dt, 0));
    const [dx, dy] = far < 0.2 ? [0, 0] : [mx, my],
      vx = (dx - this.d[0]) / W,
      vy = (dy - this.d[1]) / H;
    this.x += vx;
    this.y += vy;
    this.d = [dx, dy];
    this.rest(dt, Math.hypot(vx, vy) / dt);
    if (far > 3 || t - this.from > 0.5) this.key(g, t);
  }
  private key(g: Uint8Array, t: number) {
    this.old = g.slice();
    this.from = t;
    this.d = [0, 0];
  }
  private rest(dt: number, v: number) {
    const k = Math.exp(-dt / Sway.LEAK);
    this.x *= k;
    this.y *= k;
    this.rate = v + (this.rate - v) * k;
  }
  /** 這一格跑到哪去了（像素，含小數）。太平的地方、跑太遠的不算 */
  private find(a: Uint8Array, b: Uint8Array, W: number, cx: number, cy: number): [number, number] | null {
    const R = Sway.R,
      F = Sway.FAR,
      N = (2 * R + 1) ** 2;
    let lo = 255,
      hi = 0;
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const v = a[(cy + y) * W + cx + x];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    if (hi - lo < 24) return null;
    const cost = (dx: number, dy: number, cap = Infinity) => {
      let s = 0;
      for (let y = -R; y <= R && s < cap; y++) {
        const p = (cy + y) * W + cx,
          q = (cy + y + dy) * W + cx + dx;
        for (let x = -R; x <= R; x++) s += Math.abs(a[p + x] - b[q + x]);
      }
      return s;
    };
    let best = cost(0, 0) - N * 0.5, // 差不多的話當作沒動
      bx = 0,
      by = 0;
    for (let dy = -F; dy <= F; dy++)
      for (let dx = -F; dx <= F; dx++) {
        const c = cost(dx, dy, best) + N * 0.15 * (Math.abs(dx) + Math.abs(dy)); // 直線滑著看都一樣：選最近的
        if (c < best) ((best = c), (bx = dx), (by = dy));
      }
    if (Math.abs(bx) === F || Math.abs(by) === F || best > N * 14) return null;
    const c = cost(bx, by),
      sub = (l: number, r: number) =>
        l + r - 2 * c > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * (l + r - 2 * c)))) : 0;
    return [bx + sub(cost(bx - 1, by), cost(bx + 1, by)), by + sub(cost(bx, by - 1), cost(bx, by + 1))];
  }
}
/** 手還能往這一邊走多遠。手靠近畫面邊緣時，那一邊的行程縮短，才碰得到螢幕的邊；縮到剩四成為止，再不夠就把中央往回推。
    回傳 [中央, 往小的那邊, 往大的那邊] */
export const fit = (c: number, span: number, pad: number): [number, number, number] => {
  const least = span * 0.4,
    m = Math.min(pad, Math.max(0, 0.5 - least)),
    o = Math.min(1 - m - least, Math.max(m + least, c));
  return [o, Math.min(span, o - m), Math.min(span, 1 - m - o)];
};

/** 抽動：0.12 秒內位移超過 far（1 是半個螢幕）就鎖住，靜下來 0.25 秒才放開 */
export class Jolt {
  static WIN = 0.12;
  static CALM = 0.25;
  far = 0.9;
  until = -1;
  private q: [number, number, number][] = [];
  reset() {
    this.q = [];
    this.until = -1;
  }
  step(x: number, y: number, t: number): boolean {
    const q = this.q;
    q.push([x, y, t]);
    // 多留一筆剛好超出時間窗的，拍得慢的鏡頭才有東西可以比
    while (q.length > 2 && q[1][2] <= t - Jolt.WIN) q.shift();
    let d = 0;
    for (const [a, b] of q) d = Math.max(d, Math.hypot(x - a, y - b));
    if (d > this.far) this.until = t + Jolt.CALM;
    return t < this.until;
  }
}

export interface Look {
  /** 看得到而且可信 */
  seen: boolean;
  x: number;
  y: number;
  pinch: boolean;
  fist: boolean;
  /** 正在抽動，先不要當真 */
  held: boolean;
}
export class Pointer {
  core = new HandSignalProcessor({ deadzone: 0, curveExp: 1, fatigueLimitSec: 0 });
  jolt = new Jolt();
  at: Look = { seen: false, x: 0, y: 0, pinch: false, fist: false, held: false };
  base: Reach = { ...REACH };
  private o: CareOpts = { steady: true, spasm: false, drift: false, reach: 1 };
  private gone = -1;
  private last = -1;
  private fresh = true;
  /** 隔多久沒看到手，回來時就把那個位置當成新的中央 */
  static BACK = 4;

  set(o: CareOpts, base?: Partial<Reach>) {
    this.o = { ...o };
    if (base) this.base = { ...this.base, ...base };
    this.core.hotUpdateConfig({
      enableIntentSeparator: o.steady,
      enableLivingAnchor: o.drift,
      minCutoff: o.steady ? (o.held ? 0.8 : 1.2) : 6,
      beta: o.steady ? 0.08 : 0.6,
      maxJerk: Infinity, // 抽動交給 Jolt：每秒拍幾張都一樣準，而且能單獨開關
    });
    this.span();
  }
  private size = 0;
  private span(size?: number) {
    const b = this.base,
      c = this.core.calibration,
      s = (this.size = size || this.size),
      // 手掌露出大半就認得：左右留半個手掌，上下留八成
      [x, x0, x1] = fit(b.x, Math.max(0.015, b.sx / this.o.reach), s * 0.5),
      [y, y0, y1] = fit(b.y, Math.max(0.015, b.sy / this.o.reach), s * 0.8);
    this.core.setCalibration({
      ...c,
      centerX: x,
      centerY: y,
      halfSpanX: Math.max(x0, x1),
      halfSpanY: Math.max(y0, y1),
      spanNegX: x0,
      spanPosX: x1,
      spanNegY: y0,
      spanPosY: y1,
      baseScale: size || c.baseScale,
    });
  }
  /** 把現在的位置當成畫面中央 */
  center() {
    this.fresh = true;
  }
  step(obs: HandObservation | null, t: number): Look {
    const a = this.at;
    if (!obs || obs.confidence < 0.5) {
      if (this.gone < 0) this.gone = t;
      if (t - this.last > 0.3) Object.assign(a, { seen: false, pinch: false, fist: false });
      return a;
    }
    if (this.last >= 0 && t - this.last > Pointer.BACK) this.fresh = true;
    this.gone = -1;
    this.last = t;
    if (this.fresh) {
      this.fresh = false;
      this.base.x = 1 - obs.middleMcp2D.x;
      this.base.y = obs.middleMcp2D.y;
      this.jolt.reset();
      this.span(palmScale2D(obs));
    }
    const r = this.core.step({ ...obs, confidence: 1 }),
      held = this.o.spasm && this.jolt.step(r.rawAimX, r.rawAimY, t);
    a.seen = true;
    a.held = held;
    a.pinch = !held && r.gesture === 'PINCH';
    a.fist = !held && r.gesture === 'FIST';
    if (!held) {
      a.x = r.aimX;
      a.y = r.aimY;
    }
    return a;
  }
}

/** 停留：同一個目標待滿就算一次。手抖短暫滑出去不歸零；按過之後要先離開才會再按，選單在游標底下冒出來也不會接著誤按 */
export class Dwell {
  static SLIP = 0.18;
  on: unknown = null;
  k = 0;
  private out = 0;
  private spent = false;
  private bx = 0;
  private by = 0;
  reset() {
    this.on = null;
    this.k = this.out = 0;
    this.spent = false;
  }
  /** 剛按過（不管是哪種方式）：原地的新目標不算 */
  used(x: number, y: number) {
    this.spent = true;
    this.k = 0;
    this.bx = x;
    this.by = y;
  }
  /** what 是現在指著的東西，null 是沒有；回傳 true 就是按下 */
  step(what: unknown, x: number, y: number, dt: number, wait: number): boolean {
    if (this.spent && Math.hypot(x - this.bx, y - this.by) > 0.07) this.spent = false;
    if (what !== this.on) {
      this.out += dt;
      if (this.on !== null && this.out < Dwell.SLIP && what === null) return false;
      this.on = what;
      this.k = 0;
    }
    this.out = 0;
    if (what === null || this.spent) {
      this.k = 0;
      return false;
    }
    this.k += dt / Math.max(0.1, wait);
    if (this.k < 1) return false;
    this.used(x, y);
    return true;
  }
}

/** 推到邊緣：-1…1，離邊緣越近越快，中間是 0 */
export const edge = (v: number, from = 0.8) =>
  Math.abs(v) <= from ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - from) / (1 - from)) * 0.9;

const DIGIT: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  兩: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};
const WORDS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
/** 把說出來的號碼變成數字：「12」「十二號」「number twelve」。不是號碼就回傳 0 */
export function spoken(s: string): number {
  const t = s
    .toLowerCase()
    .replace(/[\s,，.。!！?？-]+/g, ' ')
    .replace(/number|號碼|号码|第|號|号|個|个/g, '')
    .trim();
  if (/^\d{1,2}$/.test(t)) return +t;
  const z = t.match(/^([一二兩两三四五六七八九])?(十)?([一二三四五六七八九])?$/);
  if (t && z) return z[2] ? (z[1] ? DIGIT[z[1]] : 1) * 10 + (z[3] ? DIGIT[z[3]] : 0) : z[1] && !z[3] ? DIGIT[z[1]] : 0;
  const [a, b] = t.split(' ');
  if (TENS[a]) return TENS[a] + (b ? Math.max(0, WORDS.indexOf(b)) : 0);
  return b ? 0 : Math.max(0, WORDS.indexOf(a));
}

/** 一句話邊說邊送進來好幾次、說完再送一次。已經照做過的那一段要去掉，才不會做兩次 */
export class Utterance {
  private done = '';
  rest(text: string): string {
    return this.done && (text.startsWith(this.done) || this.grew(text)) ? text.slice(this.done.length).trim() : text;
  }
  /** 前面被改寫了，但後面又多說了兩個字以上：多的那段是新的話 */
  private grew(text: string) {
    return text.length > this.done.length + 1;
  }
  took(text: string) {
    this.done = text;
  }
  end() {
    this.done = '';
  }
  /** 這句話剛才做過了，而且收尾時整句被改寫（前面對不上）：當成同一句 */
  same(text: string): boolean {
    return !!this.done && !text.startsWith(this.done) && !this.grew(text);
  }
}
/** 有沒有叫她的名字，去掉名字之後剩下什麼 */
export function called(text: string, ears: string[]): { hit: boolean; rest: string } {
  const t = text.trim(),
    low = t.toLowerCase();
  for (const e of ears) {
    const i = low.indexOf(e);
    if (i >= 0 && i < 6) return { hit: true, rest: t.slice(i + e.length).replace(/^[\s,，.。!！]+/, '') };
  }
  return { hit: false, rest: t };
}
