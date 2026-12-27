/* ───────────── 抵達時的日出 ─────────────
   第一次到一顆星球，先停在夜面的近處：恆星躲在星球背後，只看得到一圈亮邊；
   接著恆星從邊緣升起，鏡頭一路退開、繞到亮面，最後停在平常環繞的位置。
   位置都以星球中心為原點、半徑為單位。只算鏡頭在哪、看哪裡，畫面在 js/universe.ts。 */
import { clamp, lerp, sstep, type P3 } from './math';
import { Quat, Vec3 } from './vec';

/** 停在多近、藏在邊緣後面多深（弧度）、日出後先慢慢走多少（弧度） */
const NEAR = 1.95,
  HIDE = 0.05,
  CREEP = 0.3;
export class Dawn {
  t = 0;
  /** 這一段幾秒：繞到夜面、看日出、繞到亮面 */
  swing: number;
  static RISE = 3.4;
  static SWEEP = 3.6;
  /** 到平常的環繞位置做到幾成 */
  x = 0;
  /** 日出做到幾成：0 還躲著、1 完全升起 */
  rise = 0;
  /** 玩家想跳過：加快幾倍 */
  haste = 1;
  readonly pos: Vec3;
  readonly look = new Vec3(0, 0, -1);
  readonly start: Vec3;
  private q: Quat;
  private a0: number;
  private a1: number;
  private near: number;
  private e0: Vec3;
  private e1: Vec3;
  /** from 現在在哪、sun 恆星的方向、end 最後停的方向、fit 停多遠、tilt 恆星從哪裡升起（0 正右方、90 度正上方） */
  constructor(
    private from: P3,
    private sun: P3,
    end: P3,
    private fit: number,
    tilt: number,
  ) {
    const s = new Vec3().copy(sun),
      c = new Vec3().copy(end),
      e = (this.e1 = c.clone().addScaledVector(s, -c.dot(s)).normalize());
    this.near = Math.min(NEAR, fit * 0.8);
    this.a1 = c.angleTo(s);
    this.a0 = Math.PI - Math.asin(1 / this.near) + HIDE;
    this.start = new Vec3();
    // 恆星相對於星球中心的方位就是鏡頭偏的那一側：往上抬，日出才會從斜上方冒出來
    const up = new Vec3(0, 1, 0).addScaledVector(s, -s.y).normalize();
    this.e0 = e.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt)).normalize();
    this.start.copy(this.at(this.a0, 0, this.near));
    const n = new Vec3().copy(from).normalize(),
      d = this.start.clone().normalize();
    this.q = new Quat().setFromUnitVectors(n, d);
    this.swing = 0.7 + n.angleTo(d) * 0.75;
    this.pos = new Vec3().copy(from);
    this.aim(0);
  }
  /** 夜面近處與亮面之間的一點：a 是離恆星方向多少弧度 */
  private at(a: number, k: number, r: number) {
    const e = this.e0.clone().lerp(this.e1, k).normalize();
    return new Vec3().copy(this.sun).multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a)).multiplyScalar(r);
  }
  /** 看偏多少：k 是 1 時看著星球邊緣（恆星升起的那一側），0 時看著正中央 */
  private aim(k: number) {
    const c = this.pos.clone().normalize().negate(),
      s = new Vec3().copy(this.sun),
      e = s.addScaledVector(c, -s.dot(c)),
      l = e.length(),
      g = (Math.asin(clamp(1 / this.pos.length(), 0, 1)) - 0.06) * k;
    this.look.copy(c);
    if (l > 1e-4) this.look.multiplyScalar(Math.cos(g)).addScaledVector(e.divideScalar(l), Math.sin(g));
  }
  get T() {
    return this.swing + Dawn.RISE + Dawn.SWEEP;
  }
  /** 日出開始後 t 秒的鏡頭（不影響目前的進度），用來先擺好布景 */
  view(t: number) {
    const o = this.t,
      h = this.haste;
    this.t = this.swing + t;
    this.haste = 0;
    const r = { pos: this.step(0).clone(), look: this.look.clone() };
    this.t = o;
    this.haste = h;
    this.step(0);
    return r;
  }
  step(dt: number) {
    this.t += dt * this.haste;
    const t = this.t - this.swing;
    if (t < 0) {
      const k = sstep(0, this.swing, this.t),
        l = Math.hypot(this.from.x, this.from.y, this.from.z);
      this.pos
        .copy(this.from)
        .applyQuaternion(new Quat().slerp(this.q, k))
        .setLength(lerp(l, this.near, k));
      this.aim(k);
      return this.pos;
    }
    const w = clamp((t - Dawn.RISE) / Dawn.SWEEP, 0, 1),
      k = w * w * w * (w * (w * 6 - 15) + 10),
      c = CREEP * sstep(0, Dawn.RISE + 1.6, t), // 日出時已經在慢慢走，接到大圈才不會頓一下
      a = lerp(this.a0 - c, this.a1, k);
    this.rise = sstep(0.1, 1.5, t);
    this.x = w;
    this.pos.copy(this.at(a, k, lerp(this.near, this.fit, k)));
    this.aim(1 - k);
    return this.pos;
  }
}
