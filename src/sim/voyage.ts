/* ───────────── 躍遷與入軌 ─────────────
   對數躍遷：前半程 x=a(e^{kt}−1)，後半程鏡像，所以時間只隨距離的對數成長。
   前半用起點座標、後半用終點座標計算，兩端都有完整精度。長度單位和恆星系座標相同。 */
import { clamp, lerp, sstep, type P3 } from './math';
import { Quat, tangent, Vec3 } from './vec';

/** 要繞到另一側時，離目的地幾個半徑開始繞 */
const FAR = 400;
interface Bump {
  x: number;
  v: Vec3;
}
export interface Route {
  /** 從目的地看過去，現在在哪 */
  from: P3;
  /** 想停在目的地的哪一側（方向）、停多遠（半徑的倍數） */
  end: P3;
  fit: number;
  /** 出發地與目的地的半徑 */
  r0: number;
  r1: number;
  /** 速度倍率 */
  rate: number;
  /** 一定要停在 end 那一側：直直飛過去，還很遠時就繞過去，靠近時已經在那一側了 */
  round?: boolean;
}
export class Warp {
  /** 起飛前先花這麼久轉向目的地 */
  static TURN = 0.85;
  /** 方向、距離、停靠點（相對目的地） */
  dir: Vec3;
  D: number;
  o1: Vec3;
  /** 飛了幾秒、到中點要幾秒、總共幾秒 */
  t = 0;
  ta: number;
  T: number;
  speed = 0;
  /** 離起點（前半）或停靠點（後半）多遠；過中點了沒 */
  x = 0;
  half = false;
  private wait = 0;
  private a0: number;
  private a1: number;
  private k: number;
  private b0: Bump[] = [];
  private b1: Bump[] = [];
  /** 現在往哪個方向飛 */
  way: Vec3;
  /** 繞過去：最後幾秒開始繞，方位角與仰角各從多少到多少。分開繞才不會經過正上方，鏡頭不會翻過去 */
  private arc: { s: number; a: number; da: number; e: number; de: number } | null = null;
  constructor(r: Route) {
    const o0 = new Vec3().copy(r.from),
      od = o0.clone().normalize(),
      end = new Vec3().copy(r.end);
    if (r.round) end.copy(od);
    for (let i = 0; i < 20 && end.dot(od) < 0.3; i++) end.addScaledVector(od, 0.25).normalize();
    this.o1 = end.multiplyScalar(r.fit * r.r1);
    this.dir = this.o1.clone().sub(o0);
    this.D = this.dir.length();
    this.dir.divideScalar(this.D);
    this.way = this.dir.clone();
    this.a0 = 0.5 * r.r0;
    this.a1 = 0.45 * r.r1;
    const La = Math.log(this.D / 2 / this.a0 + 1),
      Lb = Math.log(this.D / 2 / this.a1 + 1);
    const turn = r.round ? od.angleTo(r.end) : 0;
    this.T = (clamp(1.9 + 0.36 * Math.log(this.D), 3.2, 14) + turn * 0.4) / r.rate;
    this.k = (La + Lb) / this.T;
    this.ta = La / this.k;
    if (r.round) {
      const az = (v: P3) => Math.atan2(v.z, v.x),
        el = (v: P3) => Math.asin(clamp(v.y, -1, 1)),
        d = az(r.end) - az(od);
      this.arc = {
        s: Math.log(Math.min(FAR * r.r1, this.D * 0.3) / this.a1 + 1) / this.k,
        a: az(od),
        da: Math.atan2(Math.sin(d), Math.cos(d)),
        e: el(od),
        de: el(r.end) - el(od),
      };
    }
  }
  /** 路上會擦到半徑 r 的天體就往旁邊讓。near 是前半程（從 at 出發），否則是後半程（往 at 抵達） */
  avoid(c: P3, r: number, at: P3, near: boolean) {
    const d = this.dir.clone().multiplyScalar(near ? 1 : -1),
      x = new Vec3().subVectors(c, at).dot(d),
      n = new Vec3().copy(at).addScaledVector(d, x).sub(c),
      l = n.length();
    if (x <= 0 || x >= this.D / 2 || l >= r) return;
    if (l < r * 0.05) n.copy(tangent(d));
    (near ? this.b0 : this.b1).push({ x, v: n.normalize().multiplyScalar(r - l) });
  }
  /** 往前 dt 秒：turn 還在轉向、go 前半程、in 後半程、end 到了 */
  step(dt: number): 'turn' | 'go' | 'in' | 'end' {
    if ((this.wait += dt) < Warp.TURN) return 'turn';
    this.t += dt;
    const { k, a0, a1 } = this;
    if (this.t < this.ta) {
      this.x = a0 * (Math.exp(k * this.t) - 1);
      this.speed = k * (this.x + a0);
      return 'go';
    }
    this.half = true;
    this.x = Math.max(0, a1 * (Math.exp(k * Math.max(0, this.T - this.t)) - 1));
    this.speed = k * (this.x + a1);
    return this.t >= this.T ? 'end' : 'in';
  }
  /** 轉向做到幾成 */
  get turn() {
    return sstep(0, Warp.TURN, this.wait);
  }
  /** 現在的位置。base：前半程是起點，後半程是目的地 */
  at(base: P3) {
    const p = new Vec3().copy(base);
    if (this.half) p.add(this.o1).addScaledVector(this.dir, -this.x);
    else p.addScaledVector(this.dir, this.x);
    for (const b of this.half ? this.b1 : this.b0)
      p.addScaledVector(b.v, sstep(0, 1, 1 - Math.abs(this.x - b.x) / b.x));
    const A = this.half && this.arc;
    if (A) {
      const k = sstep(this.T - A.s, this.T - A.s * 0.1, this.t),
        o = p.clone().sub(base),
        l = o.length(),
        a = A.a + A.da * k,
        e = A.e + A.de * k,
        n = new Vec3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
      if (k > 0) {
        p.copy(base).addScaledVector(n, l);
        this.way.copy(n).negate();
      }
    }
    return p;
  }
}
/** 入軌：從現在的位置繞到 d 那一側，停在 fit 倍半徑 */
export class Docking {
  t = 0;
  T: number;
  /** 做到幾成 */
  x = 0;
  private q: Quat;
  /** from：從星球看過去的位置（以半徑為 1） */
  constructor(
    readonly from: P3,
    d: P3,
    private fit: number,
  ) {
    const n = new Vec3().copy(from).normalize();
    this.q = new Quat().setFromUnitVectors(n, d);
    this.T = 0.95 + n.angleTo(d) * 0.6;
  }
  step(dt: number) {
    this.t += dt;
    const x = (this.x = sstep(0, this.T, this.t)),
      o = new Vec3().copy(this.from),
      l = o.length();
    return o.applyQuaternion(new Quat().slerp(this.q, x)).setLength(lerp(l, this.fit, sstep(0, 0.95, this.t)));
  }
}
