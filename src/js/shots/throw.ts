/* ───────────── 丟出去的：飛彈、小行星、炸彈與衝擊球 ───────────── */
import * as THREE from '../three';
import * as Sim from '../../sim/index';
import { PI, V3, clamp, lerp, rnd, rvec, sstep } from '../core';
import { SUN, camera, scene } from '../render';
import { U } from '../planet';
import { K, fx, parts } from '../fx';
import { Crowd } from '../crowd';
import type { Part } from '../crowd';
import { Pool } from '../pool';
import { ARMS, entities, range, run, spot } from '../range';
import { ship } from '../ship';
import { foes } from '../foes';
import { sfx } from '../sound';
import { createAsteroidMat, createBlastShellMat, createGateMat } from '../../tsl/combat/weapons';
import { launch, metals } from './common';

/* 2 飛彈齊射 */
export const missiles = {
  logic: new Sim.Volley(range, {
    trail: o => missiles.trail(o),
    hit(_o, w) {
      if (missiles.thump > 0) return;
      sfx.play('missile', { gain: rnd(0.55, 0.8), at: w });
      missiles.thump = 0.07;
    },
  }),
  get list(): any[] {
    return this.logic.list;
  },
  up: new V3(0, 1, 0),
  d: new V3(),
  thump: 0,
  g: new THREE.Group(), // 每枚一個零件，用到幾個就長到幾個
  launch(n: any) {
    this.logic.launch(n);
    launch('missile');
  },
  trail(o: any) {
    // 追空中的目標時都在眼前打轉，尾焰跟著機體縮小，低空才不會糊滿畫面
    const z = o.fw ? clamp(foes.a, 0.08, 1) : 1,
      g = lerp(0.4, 1, sstep(0, 0.45, o.x)) * z,
      c = Math.min(8, Math.ceil(o.p.distanceTo(o.l) / (0.028 * z)));
    for (let k = 0; k < c; k++) {
      const f = k / c,
        X = lerp(o.l.x, o.p.x, f),
        Y = lerp(o.l.y, o.p.y, f),
        Z = lerp(o.l.z, o.p.z, f),
        drift = (v: number) => [rnd(-v, v), rnd(-v, v), rnd(-v, v)] as [any, any, any];
      parts.emit(K.FIRE, X, Y, Z, ...drift(0.03 * z), rnd(0.14, 0.3), rnd(0.012, 0.02) * g, 3.4, 1.9, 0.7);
      if (k % 2)
        parts.emit(K.SMOKE, X, Y, Z, ...drift(0.02 * z), rnd(0.5, 1.1), rnd(0.012, 0.02) * g, 0.12, 0.115, 0.11);
    }
  },
  update(dt: number) {
    this.thump -= dt;
    range.by('missile', () => this.logic.step(dt));
    const L = this.list;
    let k = 0;
    for (const o of L) {
      if (o.T < 0 || !o.p0) continue;
      this.d.subVectors(o.p, o.l);
      if (this.d.lengthSq() < 1e-10) continue;
      if (k === this.g.children.length) this.g.add(metals.part(0));
      const m = this.g.children[k++];
      m.visible = true;
      m.position.copy(o.p as any);
      m.quaternion.setFromUnitVectors(this.up, this.d.normalize());
      m.scale.setScalar(lerp(0.4, 1, sstep(0, 0.45, o.x)) * clamp(o.p.distanceTo(camera.position) / 1.3, 0.02, 1));
    }
    for (; k < this.g.children.length; k++) this.g.children[k].visible = false;
  },
};
scene.add(missiles.g);

/* 3 小行星：灼熱迎風面 + 雜訊火焰尾 */
type Rock = THREE.Group & { rock: Mesh3; tail: Part; u: Record<string, { value: any }> };
export const asteroids = new Pool(() => {
  const g = new THREE.Group() as Rock,
    geo = new THREE.IcosahedronGeometry(1, 5),
    p = geo.attributes.position,
    v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const s =
      1 +
      0.2 * Math.sin(v.x * 3.1 + 1) * Math.cos(v.y * 2.7) +
      0.12 * Math.sin(v.z * 6.3 + v.x * 4) +
      0.06 * Math.sin(v.y * 13 + v.z * 11);
    v.multiplyScalar(s);
    p.setXYZ(i, v.x, v.y * 0.82, v.z);
  }
  const u = {
    uTime: U.uTime,
    uSunW: { value: SUN },
    uD: { value: new V3() },
    uK: { value: 1 },
    uC: { value: new V3(0.17, 0.13, 0.11) },
    uG: { value: new V3() },
  };
  g.rock = new THREE.Mesh(geo, createAsteroidMat(u));
  g.tail = flames();
  g.add(g.rock, g.tail);
  g.u = u;
  scene.add(g);
  return g;
});
// 窯門：艦艇旁撕開的傳送環，小行星從裡面被拋出來
export const gates = new Pool(() => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), createGateMat({ uA: { value: 0 }, uTime: U.uTime }));
  m.renderOrder = 4;
  scene.add(m);
  return m;
});
export function asteroid(n: any) {
  const g = asteroids.get(),
    gate = gates.get(),
    e = camera.quaternion,
    v = (x: any, y: any, z: any) => new V3(x, y, z).applyQuaternion(e),
    side = Math.random() < 0.5 ? -1 : 1,
    s = ship.rs,
    h = Math.tan((camera.fov * PI) / 360) * 2.3,
    F = n.foe,
    size = rnd(0.062, 0.082) * (F ? Math.max(0.4, s) : 1),
    spin = rvec();
  const off = v(side * h * camera.aspect * rnd(0.5, 0.66), h * rnd(0.4, 0.6), -2.3).multiplyScalar(s),
    S = camera.position.clone().add(off);
  if (S.length() < 1.3 && !F) S.setLength(1.3);
  ship.kick(1);
  launch('asteroid');
  gate.position.copy(S);
  gate.lookAt(
    spot(n)
      .multiplyScalar(F ? 1 : 0.6)
      .add(camera.position.clone().multiplyScalar(F ? 0 : 0.35)),
  );
  g.scale.setScalar(0.001);
  const o = new Sim.Asteroid(range, n, new Sim.Vec3().copy(S), v(side * 0.35, 0.45, 0.15).multiplyScalar(F ? s : 1)),
    OPEN = ARMS.asteroid.open;
  const draw = (dt: number) => {
    const { P, dir, x, t } = o,
      ga = sstep(-OPEN, -0.05, t) * (1 - sstep(0.25, 0.6, t));
    gate.material.uniforms.uA.value = ga;
    gate.scale.setScalar(0.2 * s * (0.3 + 0.7 * sstep(-OPEN, 0, t)));
    gate.visible = ga > 0;
    g.position.copy(P);
    g.u.uD.value.copy(dir);
    g.lookAt(P.x + dir.x, P.y + dir.y, P.z + dir.z);
    g.tail.a = lerp(0.22, 1, x * x);
    g.scale.setScalar(size * lerp(0.62 * s, 1, x) * sstep(-0.12, 0.06, t) + 1e-4);
    g.rock.rotateOnAxis(spin, dt * 2.6);
    if (t < 0) return;
    for (let k = dt * 130; k > 0; k--)
      if (Math.random() < k) {
        const j = rvec(size * 0.7),
          b = rnd(0, 0.12);
        parts.emit(
          Math.random() < 0.5 ? K.FIRE : K.SPARK,
          P.x + j.x - dir.x * b,
          P.y + j.y - dir.y * b,
          P.z + j.z - dir.z * b,
          dir.x * 0.7 + j.x * 3,
          dir.y * 0.7 + j.y * 3,
          dir.z * 0.7 + j.z * 3,
          rnd(0.3, 0.7),
          rnd(0.012, 0.034) * lerp(s, 1, x),
          2.8,
          1.2,
          0.3,
        );
      }
    if (Math.random() < dt * 46)
      parts.emit(
        K.SMOKE,
        P.x - dir.x * 0.2,
        P.y - dir.y * 0.2,
        P.z - dir.z * 0.2,
        0,
        0,
        0,
        rnd(0.8, 1.6),
        rnd(0.03, 0.05),
        0.07,
        0.06,
        0.055,
      );
    fx.shake = Math.max(fx.shake, x * x * 0.22);
  };
  run(o, draw, () => {
    asteroids.put(g);
    gates.put(gate);
    if (o.done !== 'hit') return;
    if (F) fx.punch(0.7, 0.09, 0.14);
    sfx.play('asteroid', { gain: 1, at: o.w });
  });
}

/* 4 反物質：內吸時畫面收縮、壓暗、短暫靜音，炸開是一顆白光，再把地表掀起來 */
export const bombs = new Pool(() => {
  const g = new THREE.Group() as THREE.Group & { rings: Part[] };
  g.rings = [metals.part(2), metals.part(3)];
  g.add(metals.part(1), ...g.rings);
  scene.add(g);
  return g;
});
/* 發光的薄殼一次畫完：衝擊球（b 是用哪一格的顏色，a 是進度）、
   行星切割環（a 是亮度，b 是切到哪個角度）、隕石與地殼的火焰尾（a 是強度）。環與尾只畫正面 */
export const SHELLS = 12,
  shellU = {
    c1: { value: Array.from({ length: SHELLS }, () => new V3()) },
    c2: { value: Array.from({ length: SHELLS }, () => new V3()) },
    tN: U.tN, // 查地表那張雜訊小貼圖：衝擊球常蓋滿畫面，現場算雜訊時兩顆就要 6 毫秒（UHD 770）
    uTime: U.uTime,
  },
  blasts = new Crowd(
    [
      new THREE.SphereGeometry(1, 64, 40),
      new THREE.TorusGeometry(1, 0.011, 10, 180),
      new THREE.SphereGeometry(1, 32, 40),
    ],
    createBlastShellMat(shellU),
    SHELLS * 2,
    5,
    true,
  ),
  flames = () => blasts.part(2);
let slot = 0;
// 下一顆衝擊球用哪一格顏色
export const shells = new Pool(() => {
  const m = blasts.part();
  m.b = slot++ % SHELLS;
  scene.add(m);
  return m;
});
export function shell(w: any, size: number, d: number, c1: number[], c2: number[]) {
  const m = shells.get();
  let t = 0;
  shellU.c1.value[m.b].set(...(c1 as [number, number, number]));
  shellU.c2.value[m.b].set(...(c2 as [number, number, number]));
  m.position.copy(w);
  m.scale.setScalar(0.01);
  m.rotation.set(rnd(0, 6), rnd(0, 6), 0);
  entities.push((dt: number) => {
    t += dt;
    if (t >= d) {
      shells.put(m);
      return false;
    }
    const x = t / d;
    m.a = x;
    m.scale.setScalar(size * (1 - Math.pow(1 - x, 3)) + 0.01);
  });
}
