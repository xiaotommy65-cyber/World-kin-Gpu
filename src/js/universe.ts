/* ═════════════════════ 宇宙 ═════════════════════
   座標：銀河座標（光年，雙精度）＋恆星系座標（u＝6371 km，雙精度）。
   渲染：有焦點星球時，原點＝星球中心、單位＝星球半徑；否則原點＝鏡頭。GPU 永遠只拿到小數字。 */
import { emit } from './bus';
import * as THREE from './three';
import * as Sim from '../sim/index';
import { AU, HOME, LY, info } from '../sim/index';
import { CALM, GFX, PI, Q, TUNE, V3, clamp, lerp, sstep, typeOf } from './core';
import { game } from './state';
import { drift } from './drift';
import { SUN, camera, orbit, post } from './render';
import { U, body, detail, ring, ringU, scars, surf, world } from './planet';
import { sunLight, viewU } from './space';
import { fx, parts, phys, rocks } from './fx';
import { wear } from './wear';
import { store } from './store';
import { belt } from './belt';
import { comet } from './comet';
import { entities } from './range';
import { ship } from './ship';
import { cockpit } from './cockpit';
import { flight } from './flight';
import { lane } from './flight-lines';
import { heading } from './heading';
import { missiles } from './shots/throw';
import { lance } from './lance';
import { moon } from './moon';
import { assets } from './assets';
import { models } from './models';
import { crack, ember, novaRing, ruin, ruinT, whole } from './ruin';
import { input } from './input';
import { hud } from './hud';
import { TALL } from './ui';
import { tracks } from './tracks';
import { scree } from './scree';
import { yard } from './yard';
import { fit, reach } from './loop';
import { camwork } from './camwork';
import { stick } from './touch';
import { course } from './course';
import { gpu } from './gpu';
import { comp, kepler, oneStar, systemOf } from './system';
import { FOV, G2W, W2G, rig } from './rig';
import { dust, stars } from './stars';
import { sky, skyJob } from './heaven';
import { coils, exo, flow, showSuns, sunBall, sunBall2, sunGlow, sunGlow2, sunU, sunsOf } from './suns';
import { far } from './far';
import { baked, survey } from './survey';

/** 真正在遠方的東西：鏡頭離開星球很遠時（攝影無人機的拉遠運鏡），只留這些 */
export const cosmos: Obj3[] = [
  sky,
  stars.mesh,
  sunBall,
  sunGlow,
  sunBall2,
  sunGlow2,
  exo,
  flow,
  coils,
  far.mesh,
  far.ring,
];

/* 導航與躍遷 */
const qLook = (q: any, dir: any) => q.setFromRotationMatrix(rig.m.lookAt(new V3(), dir, camera.up));
const NONE = new THREE.Quaternion();
// 這次開遊戲看過日出的星球；再來就直接停好，不必每次都等
const greeted = new Set<string>(),
  greetId = (p: any) => `${p.star.id}/${p.name}`,
  NODAWN = Q.get('dawn') === '0';

export interface UnivShape {
  star: any;
  planets: any[];
  suns: any;
  focus: any;
  near: any;
  target: any;
  /** 目的地是玩家自己選的；到了就作廢 */
  picked: boolean;
  t: number;
  job: any;
  low: any[];
  gal: V3;
  scan: number;
  nearStars: any[];
  /** 天上看得到的星雲，看起來最大的在前面 */
  clouds: ReturnType<typeof Sim.nebulaeNear>;
  /** 人在哪一座星雲裡；還沒算過是 undefined */
  fog: Sim.Nebula | null | undefined;
  want: any;
  galOf(): V3;
  enter(s: any): void;
  load(p: any): Generator<any, void, unknown>;
  paint(p: any, L: RT[]): Generator<any, void, unknown>;
  wash(p: any): Generator<any, void, unknown>;
  relief(): void;
  census(p: any): Generator<any, void, unknown>;
  small(p: any): Generator<any, void, unknown>;
  hang: number;
  thin: number;
  gap: number;
  roomy(steps: number): boolean;
  rush: boolean;
  hp: any;
  wait(p: any, ks: any, now: any): boolean;
  step(now?: any): void;
  finish(p: any): void;
  tidy: { p: any; im: Sim.Shot; s: number } | null;
  settle(all?: boolean): void;
  setFocus(p: any): void;
  dropFocus(): void;
  best(s: any): any;
  distTo(t: any): any;
  aim(t: any): void;
  jump(t?: any): boolean;
  warp(fd: any): void;
  dawns(p: any): boolean;
  dawn(p: any, a: V3): Sim.Dawn;
  dawns(p: any): boolean;
  dawn(p: any, a: any): Sim.Dawn;
  dock(nice?: any): void;
  toggle(): void;
  /** 站在伴星旁，往 dir 看 t 時，被巨行星擋住了沒 */
  veiled(t: any, dir: V3): boolean;
  /** 腳下這顆（14 個半徑以內），附近有別的天體更近也算它 */
  held(): { p: any; d: number } | null;
  update(dt: any, rd: any): void;
  place(): void;
  fly?: any;
  undock(): void;
}
export const univ: UnivShape = {
  star: HOME,
  planets: [],
  suns: [{ p: new V3(), R: 109, c: [1, 0.9, 0.74], w: 1 }],
  focus: null,
  near: null,
  target: null,
  picked: false,
  t: 0,
  job: null,
  low: [],
  gal: new V3(),
  scan: 0,
  nearStars: [],
  clouds: [],
  fog: undefined,
  want: null,
  galOf() {
    return new V3()
      .copy(rig.pos)
      .applyMatrix3(W2G)
      .multiplyScalar(1 / LY)
      .add(new V3(this.star.x, this.star.y, this.star.z));
  },
  enter(s) {
    if (this.job && !this.job.big) this.job = null;
    systemOf(this.star); // 剛離開的算「最近用過」
    s = this.star = oneStar(s);
    this.planets = systemOf(s);
    this.suns = sunsOf(s, this.t);
    belt.enter(s);
    comet.enter(s, this.planets);
    models.arrive(s.id);
    assets.stay(s.id);
    this.low = [...this.planets];
    const c = info(s).col;
    sunLight.value.set(...(c.map(v => lerp(v, 1, 0.45)) as [number, number, number]));
    sunU.uC.value.set(...(c as [number, number, number]));
    this.planets.forEach((p, i) => {
      kepler(p, this.t);
      p.prev.copy(p.pos);
      far.sit(p, i);
    });
    stars.dirty();
    hud.system();
    const fog = Sim.nebulaAt(s);
    if (fog && this.fog !== undefined && fog !== this.fog)
      emit('nebula.enter', { name: fog.name, kind: fog.kind.name });
    this.fog = fog;
  },
  ...survey,
  setFocus(p) {
    this.settle();
    this.focus = p;
    if (this.target === p) this.picked = false;
    store.s.been[p.star.id] = Sim.cityEra(store.s.been, p.star.id, store.pl.keys());
    game.planet = p;
    reach();
    surf.load(p.st);
    parts.n = 0;
    rocks.clear();
    const g = game,
      s = p.st;
    U.uAtm.value.set(...(p.atm as [number, number, number]));
    {
      const { look: L, surf, surface, near = surface } = typeOf(p);
      U.uAir.value = L.air;
      U.uLook.value.set(L.gain, L.gam, L.det * GFX.detail, near);
      U.uDet.value = surf.bump;
      detail.pick(surf.tex);
    }
    this.relief();
    U.uCity.value.set(...Sim.lampOf(p));
    U.uLava.value = p.lava;
    U.uCloud.value = p.cloud;
    U.uIce.value = typeOf(p).surf.ice;
    U.uThru.value = typeOf(p).surf.thru || 0;
    U.uFilm.value = typeOf(p).surf.film || 0;
    U.uHeal.value = 2;
    U.uCrit.value = 0;
    ring.visible = p.ring;
    ringU.uFade.value = 1;
    ring.scale.setScalar(1);
    world.rotation.z = p.tilt;
    world.visible = true;
    g.total = p.pop;
    g.integrity = s.integrity;
    g.alive = g.shown = s.alive;
    g.slow = 1;
    U.uFrac.value = Sim.cracked(g.integrity);
    if (s.dead) {
      crack();
      whole(false);
      ruin.settle();
      ruinT.value = ruin.gone;
      ember.quaternion.copy(camera.quaternion);
      ring.visible = false;
      hud.end(rig.mode === 'orbit');
    } else {
      whole(true);
      g.mode = 'play';
    }
    hud.planet();
  },
  dropFocus() {
    const p = this.focus,
      g = game;
    if (!p) return;
    scars.drain();
    p.st.dead = g.mode === 'dead' || g.mode === 'critical';
    p.st.integrity = g.integrity;
    p.st.alive = g.alive;
    if (p.st.dead) p.st.snap = null;
    else if (scars.stamps) this.tidy = { p, im: (p.st.snap = scars.snapshot(undefined, 0, 8)), s: 1 };
    far.mark(p);
    g.mode = 'void';
    g.slow = 1;
    for (let i = entities.length - 1; i >= 0; i--) if (entities[i](0, 0) === false) entities.splice(i, 1);
    missiles.list.length = 0;
    rocks.clear();
    parts.n = 0;
    whole(true);
    phys.solid = false;
    U.uCrit.value = 0;
    body.scale.setScalar(1);
    ruin.bell.stop();
    world.visible = false;
    ring.visible = false;
    ember.visible = novaRing.visible = false;
    this.focus = null;
    hud.end(false);
    hud.planet();
    if (!this.tidy) store.later(p);
  },
  // 剛離開的星球，傷痕快照分 8 幀拍完再存檔。有人馬上要用（存檔、又飛回來）就先 settle() 一次拍完
  tidy: null,
  settle(all = true) {
    const T = this.tidy;
    if (!T) return;
    do scars.snapshot(T.im, T.s++, 8);
    while (all && T.s < 8);
    if (T.s < 8) return;
    this.tidy = null;
    store.later(T.p);
  },
  best(s) {
    const y = systemOf(s);
    // 已經毀滅的排最後；全毀滅時還是回傳一顆，玩家自己要去看殘骸也行
    return y.reduce((a: any, b: any) => (b.pop * +!course.gone(b) > a.pop * +!course.gone(a) ? b : a));
  },
  distTo(t) {
    if (!t) return 0;
    if (t.pos)
      return t.star === this.star
        ? t.pos.distanceTo(rig.pos)
        : Math.hypot(t.star.x - this.gal.x, t.star.y - this.gal.y, t.star.z - this.gal.z) * LY;
    return Math.hypot(t.x - this.gal.x, t.y - this.gal.y, t.z - this.gal.z) * LY;
  },
  aim(t) {
    this.target = t && !t.pos && !t.belt ? oneStar(t) : t;
    this.picked = !!t;
    hud.nav(true);
  },
  /* 躍遷：路線、時間與閃避天體在 src/sim/voyage.ts */
  jump(this: UnivShape, t = this.target) {
    if (t?.belt) {
      if (rig.mode === 'orbit') this.undock();
      this.aim(t);
      emit('belt.near', { name: t.name });
      return false;
    }
    if (!t || !['play', 'dead', 'void'].includes(game.mode) || rig.mode === 'warp') return false;
    const p = t.pos ? t : this.best(t);
    if (!game.time) hud.time(hud.lastT);
    if (p === this.focus) {
      if (rig.mode === 'flight') this.dock();
      return false;
    }
    kepler(p, this.t);
    const o0 = rig.pos.clone().sub(p.pos);
    if (p.star !== this.star)
      o0.add(
        new V3(this.star.x - p.star.x, this.star.y - p.star.y, this.star.z - p.star.z)
          .applyMatrix3(G2W)
          .multiplyScalar(LY),
      );
    const rise = this.dawns(p) ? this.dawn(p, o0.clone().divideScalar(p.R)).start : null, // 直接飛到夜面那一側，看日出
      w = new Sim.Warp({
        from: o0,
        end: rise ? new V3().copy(rise).normalize() : niceDir(p),
        fit: rise ? new V3().copy(rise).length() : fit(p) * camwork.gap(),
        r0: this.focus?.R || 1,
        r1: p.R,
        rate: TUNE.warp,
        round: !!rise,
      });
    const O = new V3();
    if (this.focus) w.avoid(this.focus.pos, this.focus.R * 2.1, rig.pos, true);
    // 巨行星與伴星之間：別從巨行星身上穿過去
    if (this.focus?.host) w.avoid(this.focus.host.pos, this.focus.host.R * 1.25, rig.pos, true);
    if (p.host) w.avoid(p.host.pos, p.host.R * 1.25, p.pos.clone().add(w.o1), false);
    w.avoid(O, info(this.star).R * 3, rig.pos, true);
    w.avoid(O, info(p.star).R * 3, p.pos.clone().add(w.o1), false);
    rig.w = Object.assign(w, {
      p,
      f: this.focus,
      p0: this.focus ? rig.pos.clone().sub(this.focus.pos) : rig.pos.clone(),
    });
    rig.mode = 'warp';
    rig.t = 0;
    rig.q0.copy(camera.quaternion);
    orbit.enabled = false;
    input.down = false;
    this.want = p;
    wear.ask(p);
    if (rise) gpu.send([yard.make(), ...scree.make()]);
    gpu.baked(p, [0, 1, 2, 3]); // 目的地的著色器趁飛行途中先編
    this.target = p;
    this.picked = false;
    ship.kick(1);
    emit('warp.start', { to: p, ly: w.D / LY });
    hud.end(false);
    hud.planet();
    return true;
  },
  warp(fd) {
    const w = rig.w,
      W = rig,
      first = !w.t,
      from = () => (w.f ? w.p0.clone().add(w.f.pos) : w.p0);
    W.t += fd;
    const st = w.step(fd);
    if (st === 'turn') {
      W.pos.copy(from());
      camera.quaternion.slerpQuaternions(W.q0, qLook(W.q1, w.dir), w.turn);
      W.speed = 0;
      return;
    }
    if (first) {
      fx.punch(0.4, 0, 0.18, [0.6, 1, 0.95]);
      ship.kick(1);
    }
    // 巨行星與伴星離得太近，不會自己放掉；早點放，貼圖才來得及在途中準備好
    if (w.t > w.T * 0.25 && this.focus && this.focus !== w.p && Sim.kin(this.focus, w.p)) this.dropFocus();
    W.speed = w.speed;
    if (st === 'go') {
      W.pos.copy(w.at(from()));
      camera.quaternion.slerp(flight.peek(qLook(W.q1, w.dir)), 1 - Math.exp(-fd * 6));
      return;
    }
    if (w.p.star !== this.star) {
      // 過了中點，換到目的地的恆星系
      if (this.focus) this.dropFocus();
      this.enter(w.p.star);
    }
    W.pos.copy(w.at(w.p.pos));
    camera.quaternion.slerp(
      flight.peek(camwork.approach(qLook(W.q1, w.p.pos.clone().sub(W.pos)), w.p.R, w.p.pos.distanceTo(W.pos))),
      1 - Math.exp(-fd * (this.dawns(w.p) ? 16 : w.x < w.p.R * 30 ? 7 : 4)), // 繞到夜面時轉得快，要跟緊
    );
    if (st !== 'end') return;
    if (baked !== w.p) this.finish(w.p);
    if (this.focus !== w.p) {
      this.dropFocus();
      this.setFocus(w.p);
    }
    W.w = null;
    W.vel.set(0, 0, 0);
    this.dock(true);
    flight.whip();
    emit('warp.end', { at: w.p });
  },
  /** 第一次到這顆星球，而且恆星照得到、停的位置在亮面：演日出。特殊恆星與伴星本來就有自己的構圖 */
  dawns(p) {
    return !(NODAWN || CALM || p.host || p.st.dead || info(p.star).kind || greeted.has(greetId(p)));
  },
  /** 日出的鏡頭路線：從 a（星球半徑為單位）出發 */
  dawn(p, a) {
    return new Sim.Dawn(
      a,
      p.pos.clone().normalize().negate(),
      niceDir(p),
      fit(p) * camwork.gap(),
      TALL.matches ? 1.35 : 0.6,
    );
  },
  dock(nice?) {
    const F = this.focus,
      a = rig.pos.clone().sub(F.pos).divideScalar(F.R),
      n = a.clone().normalize(),
      d = nice ? niceDir(F) : n.clone();
    if (!nice && Math.abs(d.y) > 0.9) d.setY(0.8 * Math.sign(d.y)).normalize();
    if (!moon.staged) moon.stage(d);
    const rise = nice && this.dawns(F);
    rig.dawn = rise ? this.dawn(F, a) : null;
    if (rise) {
      yard.stage(rig.dawn!, F.atm, F.pop > 0, TALL.matches);
      // 沒有大氣的星球少了一圈亮邊，碎石多一點；有環的已經夠熱鬧，不放
      const air = Math.max(F.atm[0], F.atm[1], F.atm[2]);
      scree.stage(
        rig.dawn!,
        F.ring ? 0 : air < 0.2 ? 1 : 0.6,
        Math.round(F.seed[0] * 997 + F.seed[1] * 9973),
        TALL.matches,
      );
    }
    rig.held = input.down || Object.values(input.keys).some(Boolean);
    greeted.add(greetId(F));
    rig.in = Object.assign(new Sim.Docking(a, d, fit(F) * (nice ? camwork.gap() : 1)), { nice: !!nice });
    rig.mode = 'dock';
    rig.t = 0;
    rig.vel.set(0, 0, 0);
    rig.q0.copy(camera.quaternion);
    if (rise) rig.q0.premultiply(qLook(rig.q1, rig.dawn!.look).invert());
    else if (nice) rig.q0.premultiply(qLook(rig.q1, a.clone().negate()).invert());
    orbit.enabled = false;
  },
  veiled(t, dir) {
    const h = this.focus?.host;
    if (!h || t === h || h.st.dead) return false;
    const l = h.pos.clone().sub(rig.pos),
      k = l.dot(dir);
    return k > 0 && l.lengthSq() - k * k < h.R * h.R && k < this.distTo(t);
  },
  held() {
    const p = this.focus,
      d = p ? p.pos.distanceTo(rig.pos) - p.R : 0;
    return p && d < 14 * p.R ? { p, d } : null;
  },
  toggle() {
    if (!game.time) hud.time(hud.lastT);
    if (rig.mode === 'orbit') this.undock();
    else if (rig.mode === 'flight') {
      const n = this.held() || this.near;
      if (!n) return;
      if (this.focus === n.p && n.d < 14 * n.p.R) this.dock();
      else this.jump(n.p);
    }
    hud.nav(true);
  },
  // 離開軌道，開始自由飛行（怎麼飛在 flight.ts）
  undock() {
    rig.mode = 'flight';
    orbit.enabled = false;
    flight.begin();
    hud.end(false);
    hud.nav(true);
  },
  update(dt, rd) {
    const fd = game.time ? rd : 0,
      R = rig;
    this.t += dt;
    flight.tick(fd);
    for (const p of this.planets) {
      p.prev.copy(p.pos);
      kepler(p, this.t);
      p.rot = typeOf(p).lock ? Sim.faceSun(p.pos.x, p.pos.z) : p.rot + dt * p.spin;
    }
    this.suns = sunsOf(this.star, this.t, this.suns);
    belt.drift(dt);
    comet.drift();
    if (R.mode === 'orbit') {
      const k = input.keys,
        o = camera.position,
        a = ((k.a || k.arrowleft ? 1 : 0) - (k.d || k.arrowright ? 1 : 0)) * fd * 0.9 * lance.slow,
        z = (k.w ? 1 : 0) - (k.s ? 1 : 0);
      if (a) o.applyAxisAngle(camera.up, -a);
      if (z) o.setLength(clamp(o.length() * Math.exp(-z * fd * 0.8), orbit.minDistance, orbit.maxDistance));
      stick.orbit(o, fd);
      camwork.orbit(o, fd);
      orbit.update();
      R.pos.copy(this.focus.pos).addScaledVector(o, this.focus.R);
      R.speed = 0;
      R.thr = 0;
    } else if (R.mode === 'warp') this.warp(fd);
    else if (R.mode === 'flight') flight.step(fd);
    else {
      const F = this.focus,
        D = R.dawn;
      if (D) {
        // 重新按下任何鍵或畫面，就快轉到停好
        const held = input.down || Object.values(input.keys).some(Boolean);
        if (!held) R.held = false;
        else if (!R.held) D.haste = 4;
      }
      const o = new V3().copy(D ? D.step(fd) : R.in!.step(fd)),
        x = D ? D.x : R.in!.x;
      R.t += fd;
      R.pos.copy(F.pos).addScaledVector(o, F.R);
      qLook(R.q1, o.clone().negate());
      // 躍遷抵達：一邊繞一邊轉時，盯住星球不放，只有當初偏開的角度慢慢收掉；否則繞得遠時星球會跑出畫面
      if (D)
        camera.quaternion.slerpQuaternions(R.q0, NONE, Sim.sstep(0, D.swing, D.t)).premultiply(qLook(R.q1, D.look));
      else if (R.in!.nice) camera.quaternion.slerpQuaternions(R.q0, NONE, x).premultiply(R.q1);
      else camera.quaternion.slerpQuaternions(R.q0, R.q1, x);
      if (flight.whipK && !CALM)
        camera.quaternion.multiply(
          R.q1.setFromAxisAngle(new V3(0, 0, 1), -flight.whipS * 0.24 * Math.sin(x * PI) * (1 - x)),
        );
      if (x >= 1) flight.whipK = 0;
      R.speed = 0;
      R.thr = 0;
      if (x >= 1) {
        R.mode = 'orbit';
        orbit.enabled = true;
        camera.position.copy(o);
        camwork.settle(R.in!.nice);
        if (game.mode === 'dead') hud.end(true);
        hud.nav(true);
      }
    }
    // 最近天體、焦點切換、恆星系切換
    let n = null;
    for (const p of this.planets) {
      const d = p.pos.distanceTo(R.pos) - p.R;
      if (!n || d < n.d) n = { p, d };
    }
    this.near = n;
    const F = this.focus;
    if (F && F.pos.distanceTo(R.pos) > 70 * F.R && ['play', 'dead'].includes(game.mode)) this.dropFocus();
    // 在巨行星與伴星之間飛：離哪一顆比較近（大小也算進去）就換成那一顆
    if (R.mode === 'flight' && ['play', 'dead'].includes(game.mode) && F && n && Sim.kin(F, n.p)) {
      const d = F.pos.distanceTo(R.pos) - F.R;
      // 直飛的目標就是它：馬上換，才來得及在路上準備
      if (flight.goal ? flight.goal === n.p : n.d / Math.sqrt(n.p.R) < (0.8 * d) / Math.sqrt(F.R)) this.dropFocus();
    }
    // 直飛巨行星（或伴星）的路上會先靠近它的家人：只準備真正要去的那顆
    const T = R.mode === 'warp' ? R.w.p : flight.goal,
      c = R.mode === 'warp' || (T?.pos && n && T.star === this.star && !T.belt && Sim.kin(T, n.p)) ? T : n?.p,
      cd = c?.star === this.star ? c.pos.distanceTo(R.pos) / c.R - 1 : 1e9;
    if (!this.focus && cd < 900 && R.mode === 'flight') this.want = c;
    if (!this.focus && cd < 58 && baked === c) this.setFocus(c);
    this.hang += rd;
    this.gap = rd;
    this.step();
    // 最短的航程只有三秒多：幀數低時一幀做兩步，不然剩下的會擠在抵達那一幀，停一下
    if (rd > 1 / 45 && rig.mode === 'warp' && rig.w.T < 4 && this.job?.big) this.step();
    const f = this.focus;
    if (f) camera.position.copy(R.pos).sub(f.pos).divideScalar(f.R);
    else camera.position.set(0, 0, 0);
    const g = this.galOf();
    if ((this.scan -= rd) < 0) {
      this.scan = 0.4;
      this.nearStars = stars.near(g, 7);
      this.clouds = Sim.nebulaeNear(g);
      // 正要飛去的恆星一進到三光年內就接上，不等它變成最近的（最亮的那幾層不在 near 的名單裡）
      const o = R.mode === 'flight' && !heading.away() ? flight.goal : null,
        to = o && !o.belt && (o.pos ? o.star : o),
        c = to && to.id !== this.star.id ? { s: to, d: this.distTo(to) / LY } : this.nearStars[0],
        ds = R.pos.length() / LY;
      if (R.mode === 'flight' && !f && c && !heading.away() && c.d < ds * 0.8 && ds > 0.05) {
        const o = new V3(g.x - c.s.x, g.y - c.s.y, g.z - c.s.z).applyMatrix3(G2W).multiplyScalar(LY);
        this.enter(c.s);
        R.pos.copy(o);
      }
    }
    this.gal.copy(g);
    yard.tick(R.mode === 'dock' ? R.dawn : null, rd);
    scree.tick(R.mode === 'dock' ? R.dawn : null, rd);
    const vd = new V3();
    if (R.mode === 'warp' && R.speed) vd.copy(R.w.way).multiplyScalar(R.speed);
    else if (R.mode === 'flight') vd.copy(R.vel);
    const sp = vd.length();
    R.wf += (sstep(3.1, 8.6, Math.log10(sp + 1)) - R.wf) * (1 - Math.exp(-rd * 5));
    flight.feel(rd);
    const fov =
      FOV +
      (CALM ? 10 : 34) * R.wf +
      flight.fov +
      flight.shove +
      (R.mode === 'orbit' || R.mode === 'dock' ? 0 : cockpit.k * 12);
    if (Math.abs(fov - camera.fov) > 0.02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (sp > 1e-6) viewU.uV.value.copy(vd).divideScalar(sp);
    viewU.uB.value = R.wf * 0.62;
    const s = viewU.uRes.value.set(post.rt.width, post.rt.height);
    viewU.uPx.value = Math.max(1, s.y / 850);
    stars.update(
      g,
      vd
        .clone()
        .applyMatrix3(W2G)
        .multiplyScalar(1 / LY),
    );
    dust.update(vd, fd);
    tracks.tick(rd);
    skyJob.update(g, rd);
    camera.updateMatrixWorld(true);
    if (R.wf > 0.02) fx.shake = Math.max(fx.shake, R.wf * 0.16);
    this.place();
    ship.update(
      rd,
      f ? camera.position.length() - 1 : null,
      R.mode === 'warp'
        ? R.w && R.w.t < R.w.ta && R.t > 0.85
          ? 1
          : 0.35
        : R.mode === 'orbit'
          ? 0.12 + flight.mv.length() * (0.6 + 0.4 * flight.run)
          : Math.max(Math.abs(R.thr) * (flight.boost() ? 1 : 0.7), flight.mv.length() * (0.7 + 0.4 * flight.run)),
      R.roll * 0.12,
    );
    const su = ship.u;
    su.uSunC.value.copy(sunLight.value);
    if (f && game.mode !== 'dead') {
      const cd = camera.position.length();
      su.uFd.value.copy(camera.position).divideScalar(-cd);
      const G = typeOf(f).ground,
        k = 1 / Math.max(1, (cd - 0.6) * (cd - 0.6) * 1.4),
        dy = Math.max(0.04, 0.5 - 0.5 * su.uFd.value.dot(SUN)),
        S = su.uSunC.value,
        a = typeOf(f).look.air * 0.42;
      su.uFill.value
        .set(
          (f.atm[0] * a + G[0] * 1.5) * S.x * dy + G[3] * 1.3,
          (f.atm[1] * a + G[1] * 1.5) * S.y * dy + G[4] * 1.3,
          (f.atm[2] * a + G[2] * 1.5) * S.z * dy + G[5] * 1.3,
        )
        .multiplyScalar(k);
      ship.ember(cd, rd);
    } else {
      su.uFill.value.set(0.02, 0.03, 0.04);
      su.uEmb.value.set(0, 0, 0);
      ship.hotK = 0;
    }
    belt.update(dt);
    drift.update(rd, dt);
    lane.update(rd);
    if (lane.a > 0.01 && !f) {
      su.uFd.value.set(0, 1, -0.3).applyQuaternion(camera.quaternion).normalize();
      su.uFill.value.set(0.55, 0.62, 0.62).multiplyScalar(lane.a);
    }
  },
  place() {
    const f = this.focus,
      un = f ? f.R : 1,
      o = new V3(),
      cam = camera.position,
      px = (2 * Math.tan((camera.fov * PI) / 360)) / innerHeight;
    const put = (m: Obj3, pos: V3, R: number, min: number) => {
      o.copy(pos).sub(rig.pos);
      const d = o.length(),
        D = comp(d / un),
        r = Math.max((R / d) * D, min * px * D);
      m.position.copy(cam).addScaledVector(o, D / d);
      m.scale.setScalar(r);
      return d;
    };
    showSuns(info(this.star), this.suns, this.t, f ? f.pos : rig.pos, un, px, put);
    belt.place(cam, un, o);
    comet.place(cam, un);
    const seen: any[] = [];
    for (const p of this.planets) {
      if (p === f) continue;
      p.far = put(p.mesh, p.pos, p.R * (p.st.dead ? 0.45 : 1), 0.9);
      p.mesh.rotation.set(0, p.rot, p.tilt, 'ZYX');
      if (p.far <= 2000 * AU) seen.push(p);
    }
    far.put(seen.sort((a, b) => b.far - a.far));
    tracks.place();
  },
};
// 進場視角：太陽在右前方，明暗交界線落在畫面偏左
export function niceDir(p: any) {
  const s = p.pos.clone().normalize().negate();
  if (p.host) {
    const v = Sim.vista(p.host.pos.clone().sub(p.pos).normalize(), s, TALL.matches);
    if (v) return new V3().copy(v);
  }
  s.y = 0;
  return s
    .normalize()
    .applyAxisAngle(new V3(0, 1, 0), info(p.star).kind && !TALL.matches ? -2.68 : -1.29) // 特殊恆星：寬螢幕背光停靠，恆星與星球同框；直向放不下恆星，改看亮面
    .setY(p.ring ? (TALL.matches ? 0.36 : 0.42) : 0.17) // 有環的站高一點：平視時整片環會疊成一條線，從星球中間劃過去
    .normalize();
}
