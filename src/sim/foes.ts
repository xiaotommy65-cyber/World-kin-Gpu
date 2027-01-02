/* ───────────── 敵方小隊：血量、編隊、移動與受傷 ─────────────
   所有敵人與敵彈都活在「戰場座標」裡：原點是鏡頭，方向慢半拍跟著鏡頭轉，單位長度等於艦身的縮放 a。
   所以在軌道上、貼地高速飛行時用的是同一套動作，敵人永遠在玩家身邊、畫面上的大小也一致。
   敵彈不會自己拐彎；玩家轉向、平移或側閃時，彈道會往反方向錯開（ev），筆直飛才會被打中。
   這裡不碰畫面：要發出聲音、爆炸、提示時呼叫 port，由外面決定怎麼演。
   每個狀態的動作在 foe-brain.ts，資料的長相在 foe-types.ts。 */
import { KINDS, SQUADS, VARIANTS, type SquadPlan, type Wave } from '../data/foes';
import { FACTIONS } from '../data/factions';
import { act, STRIKING, to } from './foe-brain';
import type { Bolt, Foe, FoePort, View } from './foe-types';
import { UnitAndFactionRegistry } from './units';
import { clamp, lerp, rnd, sstep, TAU, type P3 } from './math';
import type { Garrison } from './fort';
import { point } from './mark';
import { dist, Quat, rv, Vec3 } from './vec';

export type { Bolt, Foe, FoePort, SoundOpt, View } from './foe-types';

export const UNITS = new UnitAndFactionRegistry();
for (const [id, D] of Object.entries(KINDS)) UNITS.unit({ id, ...D });
VARIANTS.forEach(v => UNITS.unit(v));
FACTIONS.forEach(f => UNITS.faction(f));

export class Squad {
  list: Foe[] = [];
  bolts: Bolt[] = [];
  held: Foe | null = null;
  lock: Foe | null = null;
  /** 戰場：縮放、方向與反方向、原點 */
  a = 1;
  q = new Quat();
  i = new Quat();
  o = new Vec3();
  /** 玩家的位置與轉向造成的錯開（戰場座標） */
  ship = new Vec3();
  ev = new Vec3();
  /** 敵人活動範圍的半寬、半高與前方距離 */
  hw = 0;
  hh = 0;
  dz = 0;
  next = 1.5;
  wave = 0;
  heavy = false;
  gap = 0;
  warn = 0;
  chain = 0;
  /** 連殺還剩幾秒、傷害倍率 */
  ct = 0;
  mult = 1;
  /** 正在出手的武器對敵的倍率，由 Range.by 設定 */
  power = 1;
  /** 多久沒被打中 */
  calm = 9;
  /** 同時最多幾架能出手 */
  turns = 3;
  /** 附近打得到的太空石頭，由小行星帶每幀填入。不是敵人，所以不在 list 裡 */
  rocks: Foe[] = [];
  /** 剛對著空中出手，還剩幾秒：戰場這時也慢半拍跟著視線，飛出去的東西才不會跟著轉頭拐彎 */
  air = 0;
  /** 開場引導的練習：不照波次派兵，敵機由引導自己放 */
  drill = false;
  /** 旗艦與駐軍，由 Garrison 自己掛上來 */
  fort!: Garrison;
  private id = 0;
  private squad?: SquadPlan;
  private planet: object | null = null;
  private pc = new Vec3();
  private x = new Vec3();
  private y = new Vec3();
  private z = new Vec3();
  private r = new Quat();
  constructor(readonly port: FoePort) {}
  get rate() {
    return Math.max(0.3, this.port.tune.foe);
  }

  /* ── 座標 ── */
  /** 戰場 → 渲染座標 */
  field(p: P3, o: Vec3) {
    return o.copy(p).multiplyScalar(this.a).applyQuaternion(this.q).add(this.o);
  }
  /** 渲染 → 戰場座標 */
  local(p: P3, o: Vec3) {
    return o.copy(p).sub(this.o).applyQuaternion(this.i).divideScalar(this.a);
  }

  /* ── 名單 ── */
  /** 打得到嗎：敵對的一方，或衛星 */
  prey(o: Foe) {
    return !!o.D.moon || !!o.D.mark || UNITS.hostile('player', o.army!);
  }
  /** 還在場上的敵機（不含友軍、飛彈、零件與正在撤退的） */
  crew() {
    return this.list.filter(o => o.st !== 'gone' && !o.D.minor && !o.D.part && this.prey(o));
  }
  /** 真正的敵人（名單裡還有衛星） */
  get rivals() {
    return this.list.filter(o => !o.D.moon);
  }
  get busy() {
    return this.list.some(o => !o.D.moon);
  }
  live(o?: Foe | null): o is Foe {
    return !!o && o.hp > 0 && (!!o.D.mark || this.list.includes(o));
  }
  /** 爆炸與貫穿會掃到的：敵人，加上太空石頭 */
  get all() {
    return this.rocks.length ? [...this.list, ...this.rocks] : [...this.list];
  }
  /** 眼前的一點：w 是現在的位置（渲染座標），之後跟著玩家一起前進 */
  point(w: P3) {
    const d = new Vec3().copy(w).sub(this.o);
    this.air = 4;
    return point(o => o.copy(this.o).add(d));
  }
  /** 離目標表面多遠：衛星是一顆大球，其他都當成一個點 */
  near(o: Foe, w: P3) {
    return o.c ? Math.max(0, dist(o.c, w) - o.R!) : o.w.distanceTo(w);
  }

  /* ── 出場與撤退 ── */
  /** 一批最多幾架 */
  cap() {
    return (this.fort.on ? [8, 12, 16] : [5, 7, 9])[this.port.tier];
  }
  add(id: string, pos: P3, slot: number, side = this.fort.on ? 'fed' : 'militia') {
    const D = UNITS.unitOf(id),
      o: Foe = {
        id: ++this.id,
        kind: D.kind,
        D,
        army: D.side || side,
        hp: D.hp,
        max: D.hp,
        p: new Vec3().copy(pos),
        v: new Vec3(0, 0, 2),
        w: new Vec3(),
        fw: new Vec3(0, 0, 1),
        st: 'enter',
        t: 0,
        cd: rnd(1.2, 3) + slot * 0.7,
        dc: 1,
        ph: rnd(0, TAU),
        sp: rnd(0.75, 1.1) * (Math.random() < 0.5 ? -1 : 1),
        slot,
        side: slot % 2 ? 1 : -1,
        n: 0,
        hit: 0,
        chg: 0,
        ice: 0,
        stag: 0,
        seen: 0,
        stung: 0,
        ld: 0,
        arm: 0,
        sw: 0,
        lg: 0,
        sx: 0,
        sy: 0,
        sr: 0,
        vis: false,
      };
    this.field(o.p, o.w);
    this.list.push(o);
    return o;
  }
  /** 放出一批；大型機從另一側進場，蜂群自成一團 */
  deploy(M: Wave, side?: string) {
    const s = Math.random() < 0.5 ? -1 : 1,
      S = new Vec3(s * (1.6 + this.hw * 3), rnd(0.7, 1.5), -7);
    let big = 0;
    for (const id of Object.keys(M)) {
      const { kind } = UNITS.unitOf(id);
      for (let i = 0; i < M[id]; i++) {
        if (kind === 'jet') {
          const k = Math.ceil(i / 2);
          this.add(id, S.clone().add(new Vec3((i % 2 ? 1 : -1) * k * 0.36, i * 0.05, -k * 0.36)), i, side);
        } else if (kind === 'swarm') {
          const o = this.add(id, new Vec3(-s * (1.4 + this.hw * 2.6), 1.1, -6.2).add(rv(0.3)), i, side);
          o.flock = i ? this.list[this.list.length - 2].flock : { id: o.id, n: M[id], ph: rnd(0, TAU), s, t: 0 };
        } else this.add(id, new Vec3(-s * (1.2 + this.hw * 2) + big * 0.6, 1.4, -6.5), big++, side);
      }
    }
    this.gap = 1.6;
    this.port.sound('jump', { offset: 0.86, rate: 1.3, gain: 0.28 });
  }
  /** 第一次遇敵一定是攔截機；之後隨機挑，不連續派同一種編隊 */
  call(heavy: boolean | 'only') {
    const first = !heavy && !this.port.downs,
      L = SQUADS.filter(q => !q.heavy === !heavy && q !== this.squad),
      q = first ? SQUADS[0] : L[(Math.random() * L.length) | 0],
      n = heavy === 'only' ? 0 : Math.min(this.cap(), (first ? 3 : 5) + this.wave);
    this.deploy(n ? q.of(n) : { mech: 1 });
    this.squad = q;
    if (heavy) this.heavy = true;
    this.wave++;
    this.port.emit('foe.wave', { first, squad: n ? q : null });
  }
  clear() {
    this.fort.drop();
    this.list.length = this.bolts.length = 0;
    this.lock = null;
    this.warn = 0;
  }
  leave() {
    this.list = this.list.filter(o => !o.D.minor);
    for (const o of this.list)
      if (o.st !== 'gone' && !o.D.moon) {
        o.st = 'gone';
        o.t = 0;
        o.chg = 0;
      }
    this.bolts.length = 0;
  }
  /** 關掉對手：全部清掉，護盾與連殺歸零 */
  off() {
    this.clear();
    this.port.pilot.shield = 1;
    this.port.pilot.stun = 0;
    this.chain = 0;
    this.mult = 1;
  }

  /* ── 傷害 ── */
  /** 追蹤中的目標沒了就換下一架，都沒有就飛往最後的位置 */
  chase<T extends { x: number; y: number; z: number; copy(v: P3): unknown }>(o: { f?: Foe | null }, last: T) {
    const far = (w: Vec3) => w.distanceTo(last);
    if (!this.live(o.f)) {
      const n = this.list
        .filter(f => f.vis && f.st !== 'gone' && f.st !== 'tow' && !f.D.moon && this.prey(f))
        .sort((a, b) => far(a.w) - far(b.w))[0];
      if (n && far(n.w) < this.a * 1.6) o.f = n;
    }
    if (this.live(o.f)) last.copy(o.f.w);
    return last;
  }
  /** 附近有護盾艦在擋嗎？護盾艦被冰凍或失去平衡時不算 */
  ward(o: Foe) {
    if (o.D.minor || o.D.part || o.kind === 'aegis') return null;
    return (
      this.list.find(
        g =>
          g.kind === 'aegis' &&
          g.army === o.army &&
          g.st !== 'gone' &&
          g.ice <= 0 &&
          g.stag <= 0 &&
          g.p.distanceTo(o.p) < 1.25,
      ) || null
    );
  }
  /** thru：穿甲棒與光刃不受護盾艦影響 */
  hurt(o: Foe, d: number, thru?: boolean) {
    if (!this.live(o) || o.st === 'gone' || !this.prey(o)) return;
    if (o.D.mark) return this.chip(o, d);
    if (!thru && this.ward(o)) {
      d *= 0.35;
      if (Math.random() < 0.4) this.port.sparks(o.w, 2, [1.5, 2.3, 2.1]);
    }
    d *= this.power * this.mult * this.port.tune.damage * (o.ice > 0 ? 1.7 : 1) * (o.stag > 0 ? 1.5 : 1);
    if (o.D.moon) this.port.moonHit(o, d);
    else if (o.D.part) d *= this.fort.soak(o, d);
    o.hp -= d;
    o.hit = Math.max(o.hit, Math.min(1, 0.16 + d / 60));
    o.stung = 0.5;
    this.port.emit('foe.hit', { foe: o, hard: !!thru || o.ice > 0 || o.stag > 0 });
    if (o.hp <= 0) this.kill(o);
  }
  /** 打太空石頭；眼前的一點打不壞 */
  private chip(o: Foe, d: number) {
    if (!o.rock) return;
    o.hp -= d * this.power * this.port.tune.damage * (o.ice > 0 ? 1.7 : 1);
    if (o.hp <= 0) this.port.rockBroke(o);
  }
  boom(w: P3, r: number, d: number, vis = 1, thru?: boolean) {
    for (const o of this.all) {
      const l = this.near(o, w);
      if (l < r + 0.08 * this.a) this.hurt(o, d * clamp(1.35 - l / r, 0.35, 1), thru);
    }
    if (vis) this.port.pop(w, vis);
  }
  targets(f?: Foe | null) {
    if (f?.D.moon || f?.D.mark) return [f];
    return this.list
      .filter(o => o.vis && o.st !== 'gone' && o.st !== 'tow' && !o.D.moon && this.prey(o))
      .sort((a, b) => Number(b === f) - Number(a === f));
  }
  /** 打在地面的爆炸也會掃到低空的敵人 */
  blast(w: P3, h: { st: { r: number }; base: number }) {
    if (this.list.length) this.boom(w, h.st.r * 1.5, h.base * 50 + 30, 0);
  }
  /** 同 sweep，但線段是戰場座標：飛行中射出的東西要跟著玩家的速度走，才追得上敵人 */
  cross(A: P3, B: P3, r: number, d: number, set: Set<unknown>, thru?: boolean) {
    return this.sweep(this.field(A, new Vec3()), this.field(B, new Vec3()), r * this.a, d, set, thru);
  }
  /** 沿線貫穿；set 記住這一發打過誰 */
  sweep(A: P3, B: P3, r: number, d: number, set: Set<unknown>, thru?: boolean) {
    const X = new Vec3().subVectors(B, A),
      L = X.lengthSq() || 1e-9,
      y = new Vec3();
    for (const o of this.all) {
      if (set.has(o)) continue;
      const t = clamp(y.subVectors(o.c || o.w, A).dot(X) / L, 0, 1);
      if (this.near(o, y.copy(A).addScaledVector(X, t)) < r) {
        set.add(o);
        const w = o.w.clone();
        this.hurt(o, d, thru);
        this.port.sparks(w, 14);
      }
    }
  }
  kill(o: Foe) {
    const i = this.list.indexOf(o),
      P = this.port.pilot;
    if (i < 0) return;
    this.list.splice(i, 1);
    o.hp = 0;
    if (this.lock === o) this.lock = null;
    if (o.D.moon) return this.port.moonBroke(o);
    if (o.D.part) return this.fort.broke(o);
    if (!o.D.minor) {
      this.chain = this.ct > 0 ? this.chain + 1 : 1;
      this.ct = 10;
      this.mult = Math.min(2, 1 + 0.15 * this.chain);
      this.calm = 9;
    }
    P.heal(o.D.back);
    this.port.died(o, o.v.clone().multiplyScalar(this.a).applyQuaternion(this.q));
    if (!o.D.minor) this.port.emit('foe.down', { foe: o, chain: this.chain });
    for (const item of UNITS.loot(o)) this.port.emit('foe.drop', { foe: o, item });
    if (o.D.minor || this.crew().length || this.fort.on) return;
    P.shield = 1;
    this.next = rnd(15, 22) / Math.sqrt(Math.max(0.2, this.port.tune.foe));
    if (this.wave) this.port.emit('foe.clear', {});
  }

  /* ── 打到玩家 ── */
  /** 回傳 false 表示被閃掉了 */
  strike(d: number, from: P3) {
    const { pilot: P, tune } = this.port;
    if (P.inv > 0 || P.stun > 0 || this.port.duel || !this.port.playing) return false;
    const l = new Vec3().subVectors(from, this.ship);
    this.calm = 0;
    P.shield = Math.max(0, P.shield - d * tune.foe * (this.fort.on ? 0.7 : 1));
    const side = l.x >= 0 ? 1 : -1;
    this.port.struck(l, side);
    this.port.emit('shield.hit', { side, left: P.shield });
    if (P.shield <= 0) {
      P.stun = 3; // 不要清掉開火鍵：失控時武器自己會停，恢復後還按著就接著打
      this.port.stunned();
      this.port.emit('shield.down', {});
    }
    return true;
  }
  shoot(o: Foe, big = false) {
    if (this.bolts.length >= [40, 64, 96][this.port.tier]) return;
    const tiny = o.kind === 'swarm',
      p = o.p.clone().addScaledVector(o.fw, big ? 0.14 : 0.08),
      v = this.ship
        .clone()
        .add(rv(big ? 0.03 : 0.055))
        .sub(p)
        .normalize()
        .multiplyScalar(big ? 2.5 : 2.9);
    this.bolts.push({ p, v, t: 0, big, s: tiny ? 0.65 : big ? 1.7 : 1, d: big ? 0.18 : tiny ? 0.045 : 0.09 });
    this.port.sound('bolt', {
      gain: big ? 0.5 : tiny ? 0.16 : 0.32,
      rate: big ? 0.7 : tiny ? 1.5 : 1.1,
      at: o.w,
    });
  }

  /* ── 敵人的腦 ── */
  /** 同時出手的架數有上限（蜂群一整群算一架），而且前後錯開，玩家才看得清楚是誰要打自己 */
  token() {
    return (
      this.gap <= 0 &&
      this.port.pilot.stun <= 0 &&
      this.port.pilot.inv <= 0 &&
      new Set<unknown>(this.list.filter(o => STRIKING.has(o.st)).map(o => o.flock || o)).size <
        (this.fort.on ? 4 : this.turns)
    );
  }
  private think(o: Foe, dt: number) {
    o.t += dt;
    if (o.flock && this.list.find(f => f.flock === o.flock) === o) o.flock.t += dt;
    o.cd -= dt;
    o.dc -= dt;
    o.stung = Math.max(0, o.stung - dt);
    o.seen = o === this.lock ? o.seen + dt : Math.max(0, o.seen - dt * 2);
    if (o.st !== 'gone' && UNITS.brainOf(o)?.(this, o, dt)) return;
    if (o.st === 'hold' && !this.prey(o)) o.st = 'patrol'; // 友軍沒有自己的動作時，只在一旁巡邏
    act(this, o, dt);
  }
  private move(o: Foe, dt: number) {
    if (o.tow) {
      if (o.st === 'tow') {
        o.v.subVectors(o.tow, o.p).divideScalar(Math.max(dt, 1e-3));
        if (o.v.length() > 6) o.v.setLength(6);
        o.p.copy(o.tow);
        this.field(o.p, o.w);
        return;
      }
      o.tow = undefined;
    }
    if (o.ice > 0) {
      o.ice -= dt;
      o.chg = 0;
      o.v.multiplyScalar(Math.exp(-dt * 3));
      if (STRIKING.has(o.st)) to(o, 'hold', 2);
    } else {
      if (o.stag > 0) o.stag -= dt;
      this.think(o, dt);
    }
    // 彼此保持距離
    for (const f of this.list)
      if (f !== o && f.st !== 'gone') {
        const d = this.x.subVectors(o.p, f.p),
          l = d.length(),
          m = Math.min(o.D.gap, f.D.gap);
        if (l < m && l > 1e-4) o.v.addScaledVector(d, ((m - l) / l) * dt * 7);
      }
    // 黑洞與反物質會把敵人吸進去
    for (const w of this.port.wells) {
      const d = this.x.subVectors(w.p, o.w),
        l = d.length(),
        R = Math.max(1.35 * this.a, 0.5);
      if (l < Math.max(0.13 * this.a, 0.05)) return this.hurt(o, 900);
      if (l < R) {
        d.applyQuaternion(this.i).divideScalar(l);
        o.v.multiplyScalar(Math.exp(-dt * 2.5));
        o.v.addScaledVector(d, dt * (9 + 5 * (1 - l / R)));
      }
    }
    o.p.addScaledVector(o.v, dt);
    this.field(o.p, o.w);
    // 不鑽進地裡，也不擋在鏡頭正前方
    const r = o.w.length(),
      lo = lerp(1.035, 1.13, sstep(0.1, 1, this.a));
    if (o.D.minor) {
      if (r < 1.02 && this.planet) {
        o.hp = 0;
        this.port.pop(o.w, 0.4);
      }
      return;
    }
    if (r < lo && this.planet) {
      o.w.multiplyScalar(Math.max(lo - 0.012, lerp(r, lo, 1 - Math.exp(-dt * 14))) / r);
      this.local(o.w, o.p);
    }
    if (o.p.z > -0.75 && o.p.z < 0.3 && o.st !== 'rush') {
      const l = Math.hypot(o.p.x, o.p.y),
        m = 0.3;
      if (l < m) o.p.x += (o.p.x >= 0 ? 1 : -1) * (m - l) * Math.min(1, dt * 9);
    }
  }
  /** 朝向與肢體 */
  private pose(o: Foe, dt: number, nf: number) {
    const mech = o.kind === 'mech',
      face = o.D.face,
      k = (n: number) => 1 - Math.exp(-dt * n),
      f = this.x,
      T = this.y;
    // 朝向：進攻時盯著玩家，其他時候朝自己飛的方向（跟著玩家往前衝時機頭朝前）
    if ((face && o.st !== 'patrol') || o.st === 'attack' || (o.st === 'swoop' && o.t > 0 && !o.n)) {
      f.subVectors(this.ship, o.p).normalize();
      if (o.st === 'gone') f.copy(o.v).normalize();
    } else {
      f.copy(o.v);
      if (!o.D.minor) f.z -= nf * 2.4;
      if (f.lengthSq() < 0.01) f.copy(o.fw);
      f.normalize();
    }
    if (o.ice <= 0 && o.stag <= 0) {
      T.copy(o.fw);
      o.fw.lerp(f, k(mech ? 6 : face ? 2.5 : o.D.minor ? 12 : 5)).normalize();
      const lat = T.cross(o.fw).y;
      o.ld += (clamp((-lat / Math.max(dt, 1e-3)) * 0.32 + (face ? o.v.x * 0.18 : 0), -1.3, 1.3) - o.ld) * k(5);
    } else if (o.stag > 0) o.ld += dt * 1.2;
    o.hit = Math.max(0, o.hit - dt * 6);
    const a1 = mech ? (o.st === 'aim' || (o.st === 'hold' && o.cd < 0.4) ? 1.5 : 0.35) : 0;
    o.arm += (a1 - o.arm) * k(7);
    o.sw += ((o.st === 'rush' ? (o.t < 0.75 ? 2.5 : -0.4) : 0.25) - o.sw) * k(o.st === 'rush' && o.t > 0.75 ? 22 : 8);
    o.lg +=
      (clamp(-o.v.length() * 0.22 - nf * 0.5, -1.1, 0) * (o.v.dot(o.fw) > 0 || nf > 0.2 ? 1 : -0.5) - o.lg) * k(5);
  }
  /** 敵彈：掃過的線段離玩家夠近才算中 */
  private fly(dt: number) {
    const B = this.bolts,
      P = this.port.pilot;
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i];
      b.t += dt;
      const p = this.x.copy(b.p);
      b.p.addScaledVector(b.v, dt).addScaledVector(this.ev, dt * clamp(b.t * 3, 0, 1));
      const d = this.y.subVectors(b.p, p),
        L = d.lengthSq() || 1e-9,
        t = clamp(this.z.subVectors(this.ship, p).dot(d) / L, 0, 1),
        near = this.z.copy(p).addScaledVector(d, t).distanceTo(this.ship);
      let die = b.t > 3 || b.p.z > 1;
      if (near < (b.big ? 0.17 : 0.14) && !b.miss) {
        if (P.inv > 0 || P.stun > 0 || this.port.duel) b.miss = true;
        else {
          this.strike(b.d, p);
          die = true;
        }
      }
      if (die || this.field(b.p, this.y).lengthSq() < 1.02) {
        B[i] = B[B.length - 1];
        B.pop();
      }
    }
  }

  /* ── 每幀 ── */
  tall = false;
  /** dt 是遊戲時間（時間暫停時為 0），rd 是真實時間 */
  step(dt: number, rd: number, V: View) {
    const f = V.focus,
      P = this.port,
      p = P.pilot;
    this.tall = V.tall;
    if (!f || V.warp) {
      if (this.list.length || this.bolts.length) this.clear();
      this.planet = null;
    } else if (this.planet !== f) {
      this.planet = f;
      this.clear();
      this.wave = 0;
      this.heavy = false;
      this.next = P.integrity < 85 ? 4 : 1.2;
    }
    this.fort.visit(V.warp ? null : f);
    this.frame(rd, V);
    // 護盾、失控、連殺倒數
    this.calm += dt;
    if (p.stun > 0) {
      p.stun = Math.max(0, p.stun - dt);
      if (!p.stun) {
        p.shield = 0.6;
        p.inv = 2.2;
        P.recovered();
        P.emit('shield.up', {});
      }
    } else if (this.calm > 4 && p.shield < 1) p.heal(dt * 0.22);
    if (this.ct > 0 && (this.ct -= dt) <= 0) {
      this.chain = 0;
      this.mult = 1;
    }
    if (f) this.dispatch(dt, V.ok);
    this.gap -= dt;
    if (dt > 0) {
      for (const o of [...this.list]) {
        if (o.D.part) continue;
        this.move(o, dt);
        if (o.hp > 0) {
          this.pose(o, dt, V.flight ? clamp(V.dive, 0, 1.6) : 0);
          P.moved(o, dt);
        }
      }
      for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].hp <= 0) this.list.splice(i, 1);
      this.fly(dt);
    } else for (const o of this.list) this.field(o.p, o.w);
    this.fort.update(dt, rd, V);
    this.warn = this.list.some(
      o => (STRIKING.has(o.st) && o.chg > 0.05) || (o.st === 'home' && o.p.distanceTo(this.ship) < 1.1),
    )
      ? 1
      : Math.max(0, this.warn - rd * 4);
  }
  /** 咬住新目標：戰場的正前方改朝向它，每架敵機在世界裡的位置不變。
      不這麼做的話，鎖定側面或背後的敵機時，敵機仍以為原來那邊才是玩家前方，進出都從鏡頭旁邊擦過，鏡頭就得猛甩 */
  private face(p: Vec3, cam: P3) {
    const was = new Quat().copy(this.q),
      z = this.x.copy(p).applyQuaternion(was).normalize().multiplyScalar(-1),
      x = this.y.copy(cam).cross(z);
    if (x.length() < 0.2 * Math.hypot(cam.x, cam.y, cam.z)) return; // 幾乎在正上方或正下方，分不出左右
    this.q.setFromBasis(x.normalize(), this.z.crossVectors(z, x), z);
    const u = this.r.copy(this.q).invert().multiply(was);
    for (const o of this.list) if (!o.D.part) for (const v of [o.p, o.v, o.fw, o.mark]) v?.applyQuaternion(u);
    for (const b of this.bolts) for (const v of [b.p, b.v]) v.applyQuaternion(u);
  }
  /** 戰場跟著鏡頭走，方向慢半拍 */
  private frame(rd: number, V: View) {
    this.a = V.a;
    this.air = Math.max(0, this.air - rd);
    const h = V.held || null;
    if (h !== this.held && h && !h.D.part && !h.D.moon && !this.fort.s) this.face(h.p, V.cam);
    this.held = h;
    if (V.flight && V.focus && this.pc.lengthSq() > 0.5)
      this.q.premultiply(this.r.setFromUnitVectors(this.y.copy(this.pc).normalize(), this.z.copy(V.cam).normalize())); // 貼地飛時跟著星球弧度一起轉，敵人才不會越落越高
    if (V.sweep != null)
      this.q.premultiply(this.r.setFromAxisAngle(this.y.set(0, 1, 0).applyQuaternion(V.look), V.sweep * rd));
    else this.q.slerp(V.look, (V.focus && this.busy) || this.air > 0 ? 1 - Math.exp(-rd * (V.flight ? 1.5 : 2.4)) : 1);
    this.i.copy(this.q).invert();
    const D = this.x.subVectors(V.cam, this.pc);
    this.pc.copy(V.cam);
    this.o.copy(V.cam);
    this.local(V.ship, this.ship);
    if (rd > 0) {
      if (V.flight) this.ev.set(V.yaw * 1.15 - V.strafe * 1.5, -V.pit, 0);
      else {
        D.applyQuaternion(this.r.copy(V.look).invert()).multiplyScalar(-0.3 / rd / this.a);
        this.ev.set(clamp(D.x, -2, 2), clamp(D.y, -2, 2), 0);
      }
    }
    this.dz = V.flight ? 2.5 : clamp(((this.o.length() - 1) / this.a) * 0.62, 1.7, 2.8);
    this.hw = V.tan * V.aspect * this.dz * 0.86;
    this.hh = Math.min(0.42, V.tan * this.dz * 0.42);
  }
  /** 派兵：星球受創到 85% 派出一批，55% 起加入機甲，清空後隔一段時間再來 */
  private dispatch(dt: number, ok: boolean) {
    const I = this.port.integrity;
    if (!ok) {
      this.fort.away();
      if (this.list.length) this.leave();
      if (!this.port.playing) {
        this.wave = 0;
        this.heavy = false;
        this.next = 1.2;
      }
    } else if (this.drill) return;
    else if (this.fort.on) this.fort.tick(dt);
    else if (I <= 85) {
      const n = this.crew().length,
        h = I <= 55;
      if (!n && (this.next -= dt) <= 0) {
        this.next = 1.2;
        this.call(h);
      } else if (n && n < this.cap() && h && !this.heavy) this.call('only');
    }
  }
}
