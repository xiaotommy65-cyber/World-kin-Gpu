/* ───────────── 敵機的火花、爆炸、殘骸與尾焰 ─────────────
   大小都跟著戰場的尺度 foes.a，低空才不會把畫面蓋白。別處要放火花走 foes.sparks、foes.pop。 */
import * as Sim from '../sim/index';
import { TUNE, V3, lerp, rnd, rvec } from './core';
import { K, parts, rocks } from './fx';
import { entities } from './range';
import { sfx } from './sound';
import { vfx } from './vfx';
import { foes, whereIs } from './foes';

type RGB = [number, number, number];
type Spot = { x: number; y: number; z: number };
let frag = 0; // 還在飛的爆炸碎片數
const _v = new V3();

export function sparks(w: Spot, n: number, c: RGB = [4.6, 2.4, 0.8]) {
  const a = foes.a;
  for (let i = n * TUNE.parts; i > 0; i--) {
    const d = rvec(rnd(0.4, 2.2) * a),
      k = n > 8 ? rnd(0.02, n > 50 ? 0.2 : 0.1) : 0; // 一次很多顆時先散開，全疊在同一點會變成一大團白光
    parts.emit(
      K.SPARK,
      w.x + d.x * k,
      w.y + d.y * k,
      w.z + d.z * k,
      d.x,
      d.y,
      d.z,
      rnd(0.2, 0.7),
      rnd(0.004, 0.009) * a,
      ...c,
    );
  }
}
/* 爆炸分四段：閃光與火花 → 沿一個方向撕開的火球 → 拖著火尾的碎片 → 翻滾之後留下的煙。
   亮的部分都很短、很小，低空時才不會把畫面蓋白 */
export function pop(w: V3, s = 1) {
  const a = foes.a * s,
    q = TUNE.parts,
    at = w.clone(),
    ax = rvec(1).normalize();
  const puff = (k: number, n: number, sp: number, r: number, lo: number, hi: number, c: RGB) => {
    for (let i = n * q; i > 0; i--) {
      const d = rvec(rnd(0.1, 0.8) * sp * a).addScaledVector(ax, rnd(-0.9, 0.9) * sp * a),
        j = rvec(0.7 * r * a);
      parts.emit(k, at.x + j.x, at.y + j.y, at.z + j.z, d.x, d.y, d.z, rnd(lo, hi), rnd(0.6, 1.2) * r * a, ...c);
    }
  };
  // 夠大的爆炸由特效工廠的火球當主體，粒子只留點綴
  const ball = s >= 0.5 && vfx.ready && vfx.room(10);
  if (ball) {
    const S = { p: at, d: ax, s: a * 0.62, seed: rnd(0, 40) };
    vfx.play('foePop', () => S);
  }
  const few = ball ? 0.4 : 1;
  sparks(at, 44 * Math.min(1.25, s), s > 1.2 ? [3, 1.5, 0.5] : undefined);
  parts.emit(K.GLOW, at.x, at.y, at.z, 0, 0, 0, 0.1, 0.3 * foes.a * Math.min(1, s), 2, 1.1, 0.5);
  puff(K.FIRE, 12 * few, 1, 0.09, 0.22, 0.55, [2.2, 1.2, 0.5]);
  puff(K.SMOKE, 3 * few, 0.5, 0.09, 0.7, 1.5, [0.07, 0.06, 0.055]);
  if (s < 0.5) return;
  // 碎片：越大的爆炸越多條，遠近都看得出「炸開」的方向
  const F: { p: V3; v: V3; l: number; d: number }[] = [];
  for (let i = Math.min(8, (s * 4 * q) | 0); i > 0 && frag < 40; i--, frag++)
    F.push({
      p: at.clone(),
      v: rvec(rnd(0.5, 1.5) * a).addScaledVector(ax, rnd(-0.8, 0.8) * a),
      l: rnd(0.45, 1.1),
      d: 0,
    });
  let t = 0,
    k = 0;
  entities.push((dt: number) => {
    t += dt;
    if (k < 1 && t > 0.08) {
      k = 1;
      puff(K.FIRE, 8 * few, 0.6, 0.12, 0.35, 0.8, [1.9, 0.72, 0.18]);
    }
    if (k < 2 && t > 0.2) {
      k = 2;
      puff(K.SMOKE, 6 * few, 0.35, 0.13, 1.1, 2.4, [0.06, 0.052, 0.05]);
    }
    for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i],
        h = 1 - t / f.l;
      if (h <= 0) {
        F.splice(i, 1);
        frag--;
        continue;
      }
      f.v.multiplyScalar(Math.exp(-1.6 * dt));
      f.p.addScaledVector(f.v, dt);
      // 依走過的距離留下火與煙，快慢都連得起來
      for (f.d += f.v.length() * dt; f.d > 0.035 * a; f.d -= 0.035 * a) {
        parts.emit(
          K.FIRE,
          f.p.x,
          f.p.y,
          f.p.z,
          0,
          0,
          0,
          0.26 * h + 0.08,
          (0.012 + 0.022 * h) * a,
          2.6,
          0.9 + 0.5 * h,
          0.22,
        );
        if (Math.random() < 0.4)
          parts.emit(K.SMOKE, f.p.x, f.p.y, f.p.z, 0, 0, 0, rnd(0.5, 1), 0.03 * a, 0.06, 0.05, 0.05);
      }
    }
    return F.length > 0 || k < 2;
  });
}
// 被擊落
export function died(o: any, v: V3) {
  const w = o.w,
    a = foes.a,
    big = o.D.big,
    tiny = o.kind === 'swarm';
  pop(w, o.D.pop);
  if (o.D.minor) return sfx.play('missile', { gain: 0.35, rate: 1.7, at: o.w });
  if (big) cook(o, v);
  for (let k = 0; k < (big ? 16 : tiny ? 4 : 9); k++)
    rocks.emit(w, rvec(rnd(0.3, 1.1) * a).addScaledVector(v, 0.5), rnd(0.008, 0.026) * a, 1, k < 3); // 殘骸帶著火掉下去，砸到地面也會留下傷痕
}

// 大型機不是一下就沒了：殘骸邊飛邊再炸兩次
export function cook(o: any, v: V3) {
  const p = whereIs(o);
  let t = 0,
    n = 0;
  entities.push((dt: number) => {
    t += dt;
    p.addScaledVector(v, dt * 0.6);
    if (Math.random() < dt * 40) sparks(p, 1);
    if (t > 0.16 + n * 0.2) {
      n++;
      pop(p.clone().add(rvec(0.09 * foes.a)), 0.55 + 0.25 * n);
    }
    return n < 2;
  });
}

// 每架敵機身上的光點、尾焰與煙
export function trail(o: any, dt: number) {
  const w = o.w,
    tail = o.D.tail,
    A = foes.a;
  // 護盾艦和被它保護的同伴之間有光點流過去，看得出該先打誰
  if (o.kind !== 'aegis' && Math.random() < dt * 9) {
    const g = foes.ward(o);
    if (g) {
      const v = _v.subVectors(o.w, g.w);
      parts.emit(K.MOTE, g.w.x, g.w.y, g.w.z, v.x * 2.4, v.y * 2.4, v.z * 2.4, 0.4, 0.011 * A, 0.9, 1.7, 1.5);
    }
  }
  if ((tail && o.ice <= 0) || (o.st === 'rush' && o.t > 0.75)) {
    const [off, step] = tail || (Sim.KINDS as Record<string, any>).jet.tail,
      b = _v
        .copy(o.fw)
        .multiplyScalar(-off * A)
        .applyQuaternion(foes.q)
        .add(w),
      l = o.tr || (o.tr = b.clone()),
      d = l.distanceTo(b),
      n = d > 0.6 * A ? 1 : Math.min(step > 0.03 ? 2 : 5, Math.ceil(d / (step * A)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      parts.emit(
        K.MOTE,
        lerp(l.x, b.x, t),
        lerp(l.y, b.y, t),
        lerp(l.z, b.z, t),
        0,
        0,
        0,
        rnd(0.14, 0.26),
        rnd(0.011, 0.015) * A,
        1.5,
        0.5,
        0.14,
      );
    }
    l.copy(b);
  } else o.tr = null;
  if (o.hp < o.max * 0.45 && Math.random() < dt * 20) {
    const j = rvec(0.1 * A);
    parts.emit(K.SMOKE, w.x, w.y, w.z, j.x, j.y, j.z, rnd(0.4, 1), rnd(0.03, 0.05) * A, 0.08, 0.07, 0.065);
  }
  if (o.ice > 0 && Math.random() < dt * 14) {
    const j = rvec(0.1 * A);
    parts.emit(K.MOTE, w.x + j.x, w.y + j.y, w.z + j.z, j.x, j.y, j.z, rnd(0.3, 0.7), 0.006 * A, 0.5, 1.2, 1.7);
  }
  if (o.stag > 0 && Math.random() < dt * 22) sparks(w, 2);
}
