/* ───────────── 把星球吸垮的：反物質與黑洞 ───────────── */
import * as THREE from '../three';
import * as Sim from '../../sim/index';
import { TAU, V3, lerp, rnd, rvec, sstep, tangent } from '../core';
import { game } from '../state';
import { camera, eye, post, scene } from '../render';
import { U } from '../planet';
import { K, fx, parts, rocks, toLocal, toWorld } from '../fx';
import { Crowd } from '../crowd';
import { Pool } from '../pool';
import { ARMS, range, run } from '../range';
import { ship } from '../ship';
import { foes } from '../foes';
import { sfx } from '../sound';
import { vfx } from '../vfx';
import { createAccretionMat, createHorizonMat } from '../../tsl/combat/weapons';
import { bombs, shell } from './throw';
import { launch, pinch, toScreen } from './common';

const BANG = 0.16;
// antimatter 這顆錄音的爆點在第幾秒
export function antimatter(n: any) {
  const F = n.foe,
    z = F ? Math.max(0.12, foes.a) : range.near,
    g = bombs.get(),
    I = ARMS.antimatter.suck,
    o = new Sim.Antimatter(range, n);
  ship.kick(1);
  launch('antimatter');
  let sucked = false,
    rung = false;
  const draw = (dt: number) => {
    const { t, w, P, x, s } = o;
    g.rings[0].rotation.set(t * 7, t * 4, 0);
    g.rings[1].rotation.set(-t * 5, 0, t * 8);
    g.position.copy(P);
    if (o.st === 'fall') {
      g.scale.setScalar(lerp(0.45, 1, s) * z);
      if (Math.random() < dt * 90)
        parts.emit(K.MOTE, P.x, P.y, P.z, w.x * 0.2, w.y * 0.2, w.z * 0.2, 0.4, 0.012, 0.6, 1.1, 2.8);
      return;
    }
    if (!sucked) {
      sucked = true;
      sfx.duck(I / (game.time || 1));
    }
    if (!rung && (1 - x) * I <= BANG) {
      rung = true;
      sfx.play('antimatter', { exact: true, rate: game.time || 1, gain: 1.1, prio: true, at: P });
    }
    g.scale.setScalar((1 - x * 0.7) * z);
    post.comp.uniforms.uDim.value = 1 - 0.68 * sstep(0, 0.8, x);
    pinch.set(P, 0.42 * x * x, 0.42 * (F ? 1 : z));
    vfx.draw('antimatterPull', x, { p: new V3().copy(P as any), d: new V3().copy(P as any).normalize(), s: z, dt });
    for (let k = dt * 620; k > 0; k--)
      if (Math.random() < k) {
        const j = rvec(rnd(0.25, 0.6) * z);
        if (!F && j.dot(w as any) < -0.05) j.negate();
        const v = -1.9;
        parts.emit(
          K.MOTE,
          P.x + j.x,
          P.y + j.y,
          P.z + j.z,
          j.x * v,
          j.y * v,
          j.z * v,
          0.34,
          rnd(0.005, 0.011),
          0.7,
          1.3,
          3,
        );
      }
  };
  run(o, draw, () => {
    const { w, P } = o;
    g.scale.setScalar(1);
    bombs.put(g);
    post.comp.uniforms.uDim.value = 1;
    if (o.done !== 'hit') return;
    pinch.set(P, -0.5, 0.6);
    if (F) {
      const p = new V3().copy(P as any),
        d = p.clone().sub(eye.cam.position).normalize();
      vfx.play('antimatterBurst', () => ({ p, d, s: 0.6 * z }));
    } else vfx.ground('antimatterBurst', n);
    // 最外面只留一層很淡的震波
    shell(w, F ? 0.72 * z : 1.25 * z, F ? 1.1 : 1.7, [0.03, 0.08, 0.2], [0.05, 0.13, 0.3]);
    if (F) fx.punch(1.1, 0.12, 0.35, [0.66, 0.62, 1.2]);
  });
}

/* 5 微型黑洞：懸浮 4 秒，吸積盤吞噬碎片，最後蒸發引爆 */
const HOLES = ARMS.blackhole.max,
  horizons = new Crowd([new THREE.SphereGeometry(0.05, 40, 24)], createHorizonMat(), HOLES, 6.2, true),
  // 零件 0 是光環、1 是吸積盤。光環是純加亮，所以透明度寫 0，就能和吸積盤用同一種混色
  disks = new Crowd(
    [new THREE.PlaneGeometry(0.3, 0.3), new THREE.RingGeometry(0.058, 0.215, 96, 1)],
    createAccretionMat({ uTime: U.uTime }),
    HOLES * 2,
    6.4,
    true,
  );
export const holes = new Pool(() => {
  const g: any = new THREE.Group();
  g.core = horizons.part();
  g.halo = disks.part(0);
  g.disk = disks.part(1);
  g.add(g.core, g.disk, g.halo);
  scene.add(g);
  return g;
});
const slots = Array(ARMS.blackhole.max).fill(0);
// 著色器裡的扭曲只有這麼多格
export function blackhole(n: any) {
  const s = slots.indexOf(0);
  if (s < 0) return;
  slots[s] = 1;
  const g = holes.get(),
    tilt = tangent(toWorld(n)).multiplyScalar(0.85),
    LIFE = ARMS.blackhole.life;
  let snd: any = null;
  const o = new Sim.BlackHole(range, n, () => {
    snd = sfx.play('blackhole', { loop: true, exact: true, gain: 0.45, rate: 0.9 * (game.time || 1), at: o.w });
    g.disk.visible = true;
  });
  ship.kick(1);
  launch('blackhole');
  const draw = (dt: number) => {
    const { t, x, H, P } = o,
      w = new V3().copy(o.w as any);
    g.position.copy(P);
    g.halo.quaternion.copy(camera.quaternion);
    if (t < 0) {
      g.scale.setScalar(lerp(0.12, 0.3, x) * o.size);
      g.disk.visible = false;
      g.halo.a = g.disk.a = 2.4;
      for (let i = 0; i < 3; i++) {
        const j = rvec(0.05);
        parts.emit(K.MOTE, P.x + j.x, P.y + j.y, P.z + j.z, -j.x * 3, -j.y * 3, -j.z * 3, 0.3, 0.006, 1.6, 0.8, 1.1);
      }
      return;
    }
    // 越吞越響、越轉越快
    snd?.vol?.(lerp(0.45, 1, sstep(0, 0.7, x)));
    snd?.set?.(1 + 0.4 * x);
    const out = sstep(LIFE - 0.22, LIFE, t),
      z = o.size * sstep(0, 0.5, t) * (0.8 + 0.45 * x + 0.03 * Math.sin(t * 23)) * (1 - out * 0.86);
    g.scale.setScalar(Math.max(0.001, z));
    g.halo.a = g.disk.a = 1 + out * 5;
    g.disk.up.copy(tilt);
    g.disk.quaternion.setFromUnitVectors(new V3(0, 0, 1), w.clone().add(tilt).normalize());
    const L = toLocal(w);
    U.uBH.value[s].set(L.x * H, L.y * H, L.z * H, Math.min(1, z) * (1 - out));
    const c = toScreen(g.position, 0.05 * z);
    post.comp.uniforms.uLens.value[s].set(c.x, c.y, c.z, 1 - out);
    fx.shake = Math.max(fx.shake, 0.1 + 0.16 * x);
    const e1 = tangent(w),
      e2 = new V3().crossVectors(w, e1),
      h = o.C ? H : 1.004; // 碎屑從地面捲起；懸在半空吞敵人時，繞著黑洞轉
    for (let k = dt * (70 + 90 * x); k > 0; k--)
      if (Math.random() < k) {
        const a = rnd(0, TAU),
          r = (rnd(0.05, 0.12 + 0.26 * x) * o.size) / h,
          p = w
            .clone()
            .addScaledVector(e1, Math.cos(a) * r)
            .addScaledVector(e2, Math.sin(a) * r)
            .normalize()
            .multiplyScalar(h),
          v = new V3()
            .crossVectors(w, p)
            .multiplyScalar(2.2)
            .addScaledVector(w, rnd(0.25, 0.6) * o.size);
        if (!o.C && Math.random() < 0.24) rocks.emit(p, v, rnd(0.003, 0.011), rnd(0.5, 1));
        else
          parts.emit(
            Math.random() < 0.7 ? K.SPARK : K.FIRE,
            p.x,
            p.y,
            p.z,
            v.x,
            v.y,
            v.z,
            rnd(0.7, 1.5),
            rnd(0.004, 0.009) * (Math.random() < 0.2 ? 3 : 1),
            1.05,
            0.4,
            0.1,
          );
      }
    for (let k = dt * 70; k > 0; k--)
      if (Math.random() < k) {
        const f = g.disk.quaternion,
          a = rnd(0, TAU),
          r = rnd(0.18, 0.36) * o.size,
          p = new V3(Math.cos(a) * r, Math.sin(a) * r, 0).applyQuaternion(f),
          v = new V3(-Math.sin(a), Math.cos(a), 0).applyQuaternion(f).multiplyScalar(Math.sqrt(0.36 / r));
        p.add(g.position);
        if (p.lengthSq() > 1.03 && p.distanceTo(camera.position) > g.position.distanceTo(camera.position) - 0.06)
          parts.emit(K.MOTE, p.x, p.y, p.z, v.x, v.y, v.z, rnd(0.4, 0.9), rnd(0.0025, 0.005), 1.3, 0.7, 0.8);
      }
  };
  run(o, draw, () => {
    const p = new V3().copy(o.P as any);
    holes.put(g);
    g.disk.visible = g.halo.visible = true;
    slots[s] = 0;
    U.uBH.value[s].w = 0;
    post.comp.uniforms.uLens.value[s].w = 0;
    snd?.stop(0.12);
    if (o.done !== 'hit') return;
    pinch.set(p, -0.55, 0.7);
    shell(o.C ? p : o.w, 1.05 * o.size, 1.3, [3, 2.3, 3.4], [1.6, 0.6, 2.4]);
    for (let i = 0; i < 150; i++) {
      const v = rvec(rnd(1.2, 3));
      parts.emit(K.MOTE, p.x, p.y, p.z, v.x, v.y, v.z, rnd(0.4, 1.1), rnd(0.004, 0.009), 3, 2.3, 3.4);
    }
    sfx.play('antimatter', { offset: BANG - 0.02, rate: 0.82, gain: 1.15, at: o.w });
  });
}
