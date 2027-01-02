/* ───────────── 敵方小隊的畫面 ─────────────
   血量、編隊、動作與出手都在 src/sim/foes.ts，種類與編隊的數值在 src/data/foes.ts。
   這裡只做三件事：把鏡頭與玩家的狀況交給它、把它的狀態畫出來、發生事情時演出爆炸與聲音。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { GFX, PI, Q, QUALITY, TUNE, V3, clamp, rnd, sstep } from './core';
import { game, pilot } from './state';
import { camera, eye, scene, setStage } from './render';
import { U } from './planet';
import { lightU } from './space';
import { wells } from './fx';
import { store } from './store';
import { FOV, rig } from './rig';
import { univ } from './universe';
import { HULLS, hull } from './foe-hulls';
import { died, pop, sparks, trail } from './foe-blast';
import { marks } from './foe-marks';
import { motion } from './motion';
import { ship } from './ship';
import { cockpit } from './cockpit';
import { flight } from './flight';
import { blade } from './blade';
import { fort } from './fort';
import { fist } from './fist';
import { grapple } from './grapple';
import { rift } from './rift';
import { lance } from './lance';
import { moon } from './moon';
import { sfx } from './sound';
import { clock } from './loop';
import { dirt } from './shots/common';
import { belt } from './belt';
import { aimAt, input } from './input';
import { latch } from './latch';
import { hud } from './hud';
import { TALL, ui } from './ui';
import { guide } from './guide';
import { emit } from './bus';
import { benching } from './late';
import { createFoeBoltMat, createFoeCutMat, createFoeMat, createFoeShieldMat } from '../tsl/combat/foe';

const KINDS: Record<string, any> = Sim.KINDS;
export const DRAWN = Object.keys(HULLS); // 要畫的每一種敵機
export const tier = () => (GFX === QUALITY.low ? 0 : GFX === QUALITY.mid ? 1 : 2); // 省電、標準、精緻
export const whereIs = (o: any) => new V3().copy(o.w); // 敵人現在的渲染座標
export const foes = new (class extends Sim.Squad {
  /** 被捏扁的那一架在哪、扁幾成（著色器讀它） */
  dent = new THREE.Vector4();
  declare jet: any;
  declare mech: any;
  declare bm: any;
  declare shell: Mesh3;
  declare cut: Mesh3;
  declare cutT: number;
  kinds = KINDS;
  squads = Sim.SQUADS;
  bub = 0; // 護盾泡泡亮著的程度
  Q = new THREE.Quaternion(); // 戰場方向，給 Three.js 的運算用
  vx = new V3();
  vy = new V3();
  vz = new V3();
  vs = new V3();
  vr = new THREE.Quaternion();
  vq = new THREE.Quaternion();
  m = new THREE.Matrix4();
  e = new THREE.Euler();
  sear: any = null; // 正在熔切敵機的聲音
  seared = 0; // 還要響幾秒
  clinked = 0;
  dt = 1 / 60;
  /* 打中敵人要聽得到：子彈是一聲聲金屬脆響，光束是持續的熔切聲；大威力的本來就有爆炸聲 */
  override hurt(o: any, d: number, thru?: boolean) {
    super.hurt(o, d, thru);
    if (d >= 40) return;
    if (d >= 8) {
      if (clock - this.clinked < 0.09) return;
      this.clinked = clock;
      if (o.D.moon) dirt(o.w, false);
      else {
        // 小型機是薄鋼板的脆響，大型機與旗艦是厚裝甲的悶響
        const big = o.D.big || o.D.part;
        sfx.own(
          big ? 'metal_hit_heavy' : 'metal_hit_light',
          { gain: big ? 0.45 : 0.4, rate: rnd(0.95, 1.12), tag: 'clink', at: o.w },
          () => sfx.play('rack', { gain: 0.6, rate: rnd(1.15, 1.42), offset: 0.24, dur: 0.17, tag: 'clink', at: o.w }),
        );
      }
    } else if (!o.D.moon && d > this.dt * 50) this.seared = 0.12;
  }
  // 每幀一次
  burnt(dt: number) {
    this.dt = dt || this.dt;
    this.seared -= dt;
    if (this.seared > 0) this.sear = sfx.hold(this.sear, 'cutter', { loop: true, gain: 0.26, rate: 1.3 });
    else if (this.sear) {
      this.sear.stop(0.12);
      this.sear = null;
    }
  }
  constructor() {
    super({
      tune: TUNE as any,
      pilot,
      get tier() {
        return tier();
      },
      get playing() {
        return game.mode === 'play';
      },
      get integrity() {
        return game.integrity;
      },
      get downs() {
        return Math.max(0, store.s.down - 2); // 開場引導的兩架不算，之後第一批正式的敵人才會照樣是好打的
      },
      get blade() {
        return !!blade.act;
      },
      get duel() {
        return !!blade.act?.foe;
      },
      get wells() {
        return wells;
      },
      sound: (n, o) => sfx.play(n, o),
      emit,
      sparks,
      pop,
      died,
      struck: (l, s) => foes.struck(l, s),
      stunned: () => foes.stunned(),
      recovered() {
        foes.bub = 1;
      },
      moved: trail,
      moonHit: (o, d) => moon.hit(o, d),
      moonBroke: o => moon.broke(o),
      rockBroke: o => belt.broke(o),
    });
    const mat = createFoeMat(
      {
        ...lightU,
        tSh: { value: null },
        uShOn: { value: 0 },
        uLiv: { value: 0 },
        uDent: { value: this.dent },
      },
      { dent: true },
    );
    for (const k in HULLS) (this as any)[k] = this.make(KINDS[k].max, mat, (HULLS as any)[k]);
    // 敵彈：拉長的亮梭
    const bg = new THREE.OctahedronGeometry(1, 1);
    bg.scale(0.009, 0.009, 0.07);
    this.bm = new THREE.InstancedMesh(bg, createFoeBoltMat(), 96 + 48); // 敵彈上限加上遠處的曳光彈
    this.bm.count = 0;
    setStage(this.bm, 6);
    // 護盾：被打中時在艦身外亮一下
    this.shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      createFoeShieldMat({
        uA: { value: 0 },
        uH: { value: new V3(0, 0, -1) },
        uC: { value: new V3(1, 1, 1) },
        uTime: U.uTime,
      }),
    );
    this.shell.visible = false;
    this.shell.renderOrder = 7;
    this.shell.scale.set(0.15, 0.12, 0.24);
    // 光刃砍中敵人時的刀光
    this.cut = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), createFoeCutMat({ uH: { value: 0 } }));
    this.cut.visible = false;
    this.cut.renderOrder = 7;
    scene.add(this.cut);
    this.cutT = 9;
  }
  make(n: number, mat: any, build: any) {
    const g = hull(build);
    for (const [k, s] of [
      ['aP', 4],
      ['aQ', 3],
    ])
      g.setAttribute(
        k as any,
        new THREE.InstancedBufferAttribute(new Float32Array(n * (s as any)), s as any).setUsage(THREE.DynamicDrawUsage),
      );
    const o = new THREE.InstancedMesh(g, mat, n);
    o.count = 0;
    o.frustumCulled = false;
    o.renderOrder = 4.7;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(o);
    return o;
  }

  /* ── 座標 ── */
  out(p: any, o = new V3()) {
    return o.copy(this.field(p, this.vt));
  } // 戰場 → 渲染座標
  into(p: any, o = new V3()) {
    return o.copy(this.local(p, this.vt));
  }
  vt = new Sim.Vec3();

  get on() {
    return guide.foe || (!!store.s.foes && Q.get('foes') !== '0');
  }
  allow() {
    return (
      this.on &&
      univ.focus &&
      game.mode === 'play' &&
      (rig.mode === 'orbit' || rig.mode === 'flight' || rig.mode === 'dock') &&
      !benching() &&
      (guide.i < 0 || guide.foe) &&
      !ui.title
    );
  }

  // 塗裝：0 一般守軍的氧化紅，1 聯邦駐軍的深藍灰
  livery(v: number) {
    this.jet.material.uniforms.uLiv.value = v;
  }
  set(on: boolean) {
    store.s.foes = on ? 1 : 0;
    store.mark = '';
    if (univ.focus) hud.planet();
    if (!on) this.off();
  }
  /* 準心附近有沒有敵人：用上一幀算好的螢幕位置。滑鼠最準；手機的開火鍵只能打畫面中央，所以範圍放大，
    軌道上幾乎整個畫面都吸得到（那時轉不了頭）。已經鎖定的那架優先，才不會跳來跳去 */
  find(x: number, y: any, k = 1) {
    if (latch.o) return latch.o;
    const btn = !input.down || input.aim,
      R =
        (input.touch
          ? btn
            ? rig.mode === 'flight'
              ? 86
              : Math.max(70, Math.min(innerWidth, innerHeight) * 0.36)
            : 44
          : 28) *
        TUNE.lock *
        k;
    let b = null,
      m = 1e9;
    let far = null;
    for (const o of this.list) {
      if (!o.vis || o.st === 'gone' || o.st === 'tow' || !this.prey(o)) continue;
      const d = Math.hypot(o.sx - x, o.sy - y) - o.sr,
        q = o === this.lock ? d - 30 : d;
      if (o.D.moon) {
        if (d < (input.touch ? 26 : 5)) far = o; // 衛星很大，準心真的壓到才算，而且敵人優先
        continue;
      }
      if (d < R && q < m) {
        m = q;
        b = o;
      }
    }
    return b || far;
  }

  sparks(w: { x: number; y: number; z: number }, n: number, c?: [number, number, number]) {
    sparks(w, n, c);
  }
  pop(w: V3, s?: number) {
    pop(w, s);
  }

  /* ── 玩家被打中 ── */
  struck(l: any, s: any) {
    this.bub = 1;
    this.shell.material.uniforms.uH.value
      .copy(l)
      .applyQuaternion(this.q)
      .applyQuaternion(this.vr.copy(ship.g.quaternion).invert())
      .normalize();
    motion.play('hit', s);
    lance.jolt();
    grapple.jolt();
    rift.jolt();
    fist.jolt();
  }
  stunned() {
    this.bub = 1.6;
    this.pop(ship.g.position, 0.5);
  }
  draw() {
    // 一次只會有一架被捏或被打扁
    const bent = this.list.find(o => o.dent);
    if (bent) this.dent.set(bent.w.x, bent.w.y, bent.w.z, bent.dent!);
    else this.dent.w = 0;
    for (const kind of DRAWN) {
      const M = (this as any)[kind],
        P = M.geometry.attributes.aP,
        Q3 = M.geometry.attributes.aQ;
      let n = 0;
      for (const o of fort.far.length ? [...this.list, ...fort.far] : this.list) {
        if (o.kind !== kind || n >= P.count) continue;
        const s = o.D?.size ?? KINDS[kind].size;
        const z = this.vz.copy(o.fw).negate(),
          x = this.vx.set(0, 1, 0).cross(z).normalize(),
          y = this.vy.crossVectors(z, x);
        this.m.makeBasis(x, y, z);
        this.vr
          .setFromRotationMatrix(this.m)
          .multiply(
            this.vq.setFromEuler(
              this.e.set(
                kind === 'mech' ? -0.1 - 0.25 * clamp(o.v.dot(o.fw), 0, 1) : 0,
                o.stag > 0 ? o.stag * 2.5 : 0,
                -o.ld,
              ),
            ),
          )
          .premultiply(this.Q);
        this.m.compose(o.w, this.vr, this.vs.setScalar(this.a * s * (o.st === 'gone' ? 1 - sstep(1.4, 2.2, o.t) : 1)));
        M.setMatrixAt(n, this.m);
        P.setXYZW(n, o.arm, o.sw || 0, o.lg || 0, o.hit);
        Q3.setXYZ(n, o.chg, clamp(o.ice * 2, 0, 1), 1 - clamp((o.hp / o.max) * 1.4, 0, 1));
        n++;
      }
      M.count = n;
      M.visible = n > 0;
      if (n) {
        M.instanceMatrix.needsUpdate = P.needsUpdate = Q3.needsUpdate = true;
      }
    }
    let n = 0;
    for (const b of fort.tr.length ? [...this.bolts, ...fort.tr] : this.bolts) {
      this.out(b.p, this.vx);
      this.vy.copy(b.v).applyQuaternion(this.q).normalize();
      this.vr.setFromUnitVectors(this.vz.set(0, 0, 1), this.vy);
      this.bm.setMatrixAt(n++, this.m.compose(this.vx, this.vr, this.vs.setScalar(this.a * b.s)));
    }
    this.bm.count = n;
    this.bm.visible = n > 0;
    if (n) this.bm.instanceMatrix.needsUpdate = true;
  }

  /* ── 每幀 ── */
  update(dt: number, rd: number) {
    this.burnt(dt);
    const f = univ.focus,
      R = rig,
      c = camera,
      A = ship.rs,
      fly = R.mode === 'flight',
      tV = Math.tan((FOV * PI) / 360);
    this.step(dt, rd, {
      focus: f,
      warp: R.mode === 'warp',
      flight: fly,
      ok: this.allow() && c.position.length() < 10,
      cam: c.position,
      look: c.quaternion,
      ship: ship.g.position,
      a: A,
      yaw: R.yaw || 0,
      pit: R.pit || 0,
      strafe: R.ns || 0,
      dive: R.nf || 0,
      sweep: latch.o ? latch.sweep() : null,
      held: latch.o,
      tan: tV,
      aspect: c.aspect,
      tall: TALL.matches,
    });
    this.Q.copy(this.q as any);
    fort.show(dt);
    moon.update(dt, rd);
    cockpit.u.uWarn.value = this.warn;
    // 螢幕位置：鎖定、準心與指示都用這一份
    const W = innerWidth,
      H = innerHeight,
      see = eye.cam,
      px = H / 2 / Math.tan((see.fov * PI) / 360);
    for (const o of this.list) {
      const w = (o.D.moon ? o.c : o.w)!,
        v = this.vx.copy(w).project(see),
        d = see.position.distanceTo(w);
      o.sx = (v.x * 0.5 + 0.5) * W;
      o.sy = (0.5 - v.y * 0.5) * H;
      o.sr = ((o.D.moon ? o.R : o.D.r * A)! / d) * px;
      const z = v.z < 1;
      o.back = !z;
      const L = this.vy.subVectors(o.w, c.position).divideScalar(d),
        b = c.position.dot(L),
        hid = f && b < 0 && -b < d && c.position.lengthSq() - b * b < 0.98;
      o.vis = z && !(o.D.moon ? o.hide : hid) && o.sx > -20 && o.sx < W + 20 && o.sy > -20 && o.sy < H + 20;
    }
    this.lock =
      game.mode === 'play' && !ui.on && !ui.title && (input.touch || input.over) && this.list.length
        ? this.find(...(aimAt() as [any, any, any]))
        : null;
    this.bub = Math.max(0, this.bub - rd * 2.4);
    const S = this.shell;
    S.visible = this.bub > 0 || flight.inv > 1;
    if (S.visible) {
      const u = S.material.uniforms;
      u.uA.value = Math.max(Math.min(1, this.bub), flight.inv > 1 ? 0.25 : 0);
      ship.stun > 0 ? u.uC.value.set(2.2, 0.6, 0.2) : u.uC.value.set(0.75, 1.5, 1.45);
      S.scale.set(...((ship.m > 0.5 ? [0.13, 0.19, 0.13] : [0.125, 0.1, 0.21]) as [number, number, number]));
    }
    if (this.cut.visible) {
      this.cutT += dt;
      this.cut.material.uniforms.uH.value = this.cutT / 0.16;
      if (this.cutT > 0.34) this.cut.visible = false;
    }
    this.draw();
    marks.tick(rd);
  }

  init() {
    ship.g.add(this.shell);
    marks.init();
  }
})();
