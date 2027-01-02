/* ───────────── 切開與凍住星球的：熔岩噴流、天基棒、切割光、冷凍光 ───────────── */
import * as THREE from '../three';
import * as Sim from '../../sim/index';
import { PI, V3, lerp, rnd, rvec, sstep, tangent } from '../core';
import { game } from '../state';
import { camera, scene } from '../render';
import { K, fx, parts, toWorld } from '../fx';
import { Pool } from '../pool';
import { ARMS, entities, range, run, shrink } from '../range';
import { arc, beamIce, ship } from '../ship';
import { foes } from '../foes';
import { sfx } from '../sound';
import { metals, _s, launch, camAxes } from './common';
import { blasts } from './throw';

/* 6 動能穿甲棒 */
// c 給了顏色就用那個（長槍是電漿色），否則是岩漿的橘金
export const jetPuff = (w: any, k: number, c?: number[]) => {
  const o = w.clone().normalize(),
    d = rvec(0.16 * k).addScaledVector(o, rnd(0.7, 2.2) * (0.4 + k));
  parts.emit(
    K.SPARK,
    o.x,
    o.y,
    o.z,
    d.x,
    d.y,
    d.z,
    rnd(0.5, 1.4),
    rnd(0.004, 0.009),
    c ? c[0] * 2 : 4.6,
    c ? c[1] * 2 : 2.6,
    c ? c[2] * 2 : 0.95,
  );
  if (Math.random() < 0.35)
    parts.emit(
      K.FIRE,
      o.x,
      o.y,
      o.z,
      d.x * 0.45,
      d.y * 0.45,
      d.z * 0.45,
      rnd(0.3, 0.7),
      rnd(0.03, 0.06) * (0.5 + k),
      ...((c || [2.8, 1.3, 0.4]) as [number, number, number]),
    );
};
export function jet(n: any, life: number, k: number, c?: number[]) {
  let t = 0;
  entities.push((dt: number) => {
    t += dt;
    if (t > life || game.mode !== 'play') return false;
    const w = toWorld(n),
      a = 1 - t / life;
    for (let i = dt * 260 * k * a; i > 0; i--) if (Math.random() < i) jetPuff(w, k * (0.5 + a), c);
  });
}
// 雷射拖過的地方：溝槽先發亮，不到一秒後沿線依序炸開
let veinSnd = 0;
export function vein(n: any) {
  const o = new Sim.Vein(range, n);
  run(o, null, () => {
    if (o.done !== 'hit' || (game.t - veinSnd <= 0.1 && game.t >= veinSnd)) return;
    veinSnd = game.t;
    sfx.play('missile', { gain: rnd(0.4, 0.55), rate: rnd(0.8, 1), at: toWorld(n) });
  });
}
export const rods = new Pool(() => {
  const m = metals.part(4);
  scene.add(m);
  return m;
});
// 從 a 到 b 留下一排光點
const streak = (a: any, b: any, gap: number, most: number, life: number, size: any) => {
  const c = Math.min(most, Math.ceil(b.distanceTo(a) / gap));
  for (let i = 0; i < c; i++) {
    _s.lerpVectors(a, b, i / c);
    parts.emit(K.MOTE, _s.x, _s.y, _s.z, 0, 0, 0, rnd(0.12, life), rnd(...(size as [any, any])), 2.4, 1.7, 1.1);
  }
};
export function rod(n: any) {
  const g = rods.get(),
    o = n.foe ? new Sim.Rail(range, n) : new Sim.Rod(range, n),
    d = new V3(),
    up = new V3(0, -1, 0);
  let put = false;
  const stow = () => {
      if (!put) rods.put(g);
      put = true;
    },
    clang = () => sfx.play('rod', { gain: 1.1, prio: true, at: g.position });
  ship.kick(1);
  launch('rod');
  fx.punch(0.16, 0, 0.05);
  if (o instanceof Sim.Rail) {
    // 打敵人：一直線穿過整排
    const draw = () => {
      const a = foes.a,
        W = new V3().copy(o.w as any);
      g.position.copy(W);
      g.quaternion.setFromUnitVectors(up, d.copy(o.d as any).applyQuaternion(foes.q as any));
      g.scale.setScalar(Math.max(0.12, a) * 0.8);
      streak(foes.out(o.L), W, 0.03, 16, 0.4, [0.008 * a, 0.014 * a]);
    };
    return run(o, draw, () => {
      stow();
      if (o.done === 'hit') clang();
    });
  }
  const draw = () => {
    if (put) return;
    d.subVectors(o.P as any, o.L as any);
    if (d.lengthSq() > 1e-9) g.quaternion.setFromUnitVectors(up, d.normalize());
    g.position.copy(o.P as any);
    g.scale.setScalar(lerp(0.35, 1, o.x));
    streak(o.L, o.P, 0.02, 14, 0.35, [0.006, 0.011]);
    if (!o.in) return;
    stow();
    clang();
  };
  run(o, draw, stow);
}

/* 7 行星切割環 */
export const hoops = new Pool(() => {
  const m = blasts.part(1);
  scene.add(m);
  return m;
});
export function cutter(n: any) {
  if (n.foe) return saw(n);
  const m = hoops.get(),
    A = ship.bow(),
    [cr, cu] = camAxes(),
    o = new Sim.Cutter(range, n, new Sim.Vec3().copy(cu.multiplyScalar(0.85).addScaledVector(cr, 0.5))),
    bas = new THREE.Matrix4(),
    snd = sfx.play('cutter', { loop: true, gain: 0.55 });
  ship.kick(1);
  launch('cutter');
  m.b = 0;
  const draw = (dt: number) => {
    m.quaternion.setFromRotationMatrix(bas.makeBasis(toWorld(n), toWorld(o.E), toWorld(o.X)));
    if (o.close < 1) {
      const x = o.close;
      // 先飛遠再變大，才不會貼著鏡頭掃過去
      m.position.copy(A).multiplyScalar(1 - sstep(0.02, 0.8, x));
      m.scale.setScalar(lerp(0.05, 1.5, Math.pow(sstep(0.05, 0.8, x), 1.6)) - 0.28 * sstep(0.72, 1, x));
      m.a = sstep(0, 0.2, x) * 0.9;
      return;
    }
    m.position.set(0, 0, 0);
    m.scale.setScalar(lerp(1.22, 1.035, sstep(0, 0.12, o.x)));
    m.a = 1 + 0.25 * Math.sin(o.t * 60);
    m.b = o.to;
    fx.shake = Math.max(fx.shake, 0.2);
    for (const s of [o.to, -o.to]) {
      const w = toWorld(o.at(s));
      parts.emit(K.GLOW, w.x * 1.02, w.y * 1.02, w.z * 1.02, 0, 0, 0, 0.06, rnd(0.12, 0.17), 1.2, 2.6, 2);
      for (let i = dt * 150; i > 0; i--) if (Math.random() < i) jetPuff(w, 0.45);
    }
  };
  run(o, draw, () => {
    hoops.put(m);
    snd?.stop(0.2);
    if (o.done === 'hit') sfx.play('asteroid', { gain: 0.9, rate: 1.3 });
  });
}
// 打敵人：縮小成一輪飛鋸，沿路切過去
function saw(n: any) {
  const m = hoops.get(),
    o = new Sim.Saw(range, n),
    snd = sfx.play('cutter', { loop: true, gain: 0.5, rate: 1.25, at: n.foe.w });
  ship.kick(1);
  launch('cutter');
  m.b = 0;
  const draw = () => {
    const t = o.t;
    m.position.copy(o.w);
    snd?.move?.(o.w);
    m.quaternion.setFromUnitVectors(_s.set(0, 0, 1), o.d).premultiply(foes.Q);
    m.rotateZ(t * 16);
    m.scale.setScalar(o.r * foes.a);
    m.b = (t * 9) % PI;
    m.a = 1.4 * (1 - sstep(1.3, 1.6, t));
  };
  run(o, draw, () => {
    hoops.put(m);
    snd?.stop(0.2);
  });
}

/* 8 冰凍射線：光束。同時只畫最後射出的那一道 */
let iceRay: any = null;
function icy(o: any, rate: number, draw: any) {
  const B = beamIce.material.uniforms,
    snd = sfx.play('freeze', { loop: true, gain: 0.6, rate, at: o.w });
  ship.kick(1);
  iceRay = o;
  const each = (dt: any) => {
    const A = ship.bow();
    B.A.value.copy(A);
    B.B.value.copy(o.w);
    snd?.move?.(o.w);
    draw(dt, B, A);
    beamIce.visible = true;
  };
  run(o, each, () => {
    if (iceRay === o) beamIce.visible = false;
    snd?.stop(0.25);
  });
}
// 打敵人：凍住目標和旁邊的敵人
function chill(n: any) {
  const o = new Sim.Chill(range, n, e => foes.sparks(e.w, 16, [0.8, 1.7, 2.4]));
  icy(o, 1.1, (_dt: any, B: any, A: any) => {
    const a = foes.a;
    B.M.value.copy(A).add(o.w).multiplyScalar(0.5);
    B.uP.value = sstep(0, 0.1, o.x) * sstep(1, 0.8, o.x);
    B.uW.value = (0.05 * a) / Math.max(0.3 * a, camera.position.distanceTo(o.w as any));
  });
}
export function freeze(n: any) {
  if (n.foe) return chill(n);
  const o = new Sim.Freeze(range, n),
    f = o.f;
  fx.wave(n, { d: ARMS.freeze.time * 1.15, max: f.max, w: 0.03, c: [0.35, 1.3, 2] });
  icy(o, 1, (dt: number, B: any, A: any) => {
    const { x, t, w } = o;
    B.M.value.copy(arc(A, w));
    B.uP.value = sstep(0, 0.06, x) * sstep(1, 0.88, x) * (0.85 + 0.15 * Math.sin(t * 50));
    B.uW.value = 0.075 / Math.max(0.4, camera.position.distanceTo(w as any));
    fx.light(n, shrink.light({ h: 0.2, c: [0.25, 0.8, 1.4], d: 0.2, f: 7 }));
    fx.shake = Math.max(fx.shake, 0.07);
    for (let i = dt * 110; i > 0; i--)
      if (Math.random() < i) {
        const q = toWorld(
            n
              .clone()
              .addScaledVector(tangent(n), Math.tan(Math.min(1.2, f.r)) * Math.sqrt(Math.random()))
              .normalize(),
          ),
          v = rvec(0.12).addScaledVector(q, rnd(0.05, 0.4));
        parts.emit(
          K.MOTE,
          q.x * 1.005,
          q.y * 1.005,
          q.z * 1.005,
          v.x,
          v.y,
          v.z,
          rnd(0.5, 1.3),
          rnd(0.003, 0.007),
          0.45,
          1,
          1.4,
        );
      }
    if (Math.random() < dt * 20) {
      const v = rvec(0.1);
      parts.emit(
        K.SMOKE,
        w.x,
        w.y,
        w.z,
        w.x * 0.15 + v.x,
        w.y * 0.15 + v.y,
        w.z * 0.15 + v.z,
        rnd(1, 2),
        rnd(0.05, 0.1),
        0.28,
        0.36,
        0.42,
      );
    }
  });
}
