/* ───────────── 改裝所的蒸氣 ───────────── */
import * as THREE from '../three';
import { createPuffMat } from '../../tsl/craft/dock';
import { CALM, clamp } from '../core';
import { exp, sqrt, min, G, rnd } from './gear';

/* ── 粒子 ── 噴漆的霧、蒸氣、尾焰 */
export const PN = 900,
  ps = {
    v: new Float32Array(PN * 3),
    k: new Float32Array(PN * 4),
    l: new Float32Array(PN),
    L: new Float32Array(PN),
    z: new Float32Array(PN),
    g: new Float32Array(PN),
    i: 0,
    live: 0,
  };
const pg = new THREE.InstancedBufferGeometry(),
  aP = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4),
  aC = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4);
pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
pg.setIndex([0, 1, 2, 0, 2, 3]);
pg.setAttribute('aP', aP.setUsage(THREE.DynamicDrawUsage));
pg.setAttribute('aC', aC.setUsage(THREE.DynamicDrawUsage));
pg.instanceCount = PN;
export function puff(p: number[], v: number[], life: number, size: number, grow: number, c: number[]) {
  const i = (ps.i = (ps.i + 1) % PN);
  (aP.array as Float32Array).set(p, i * 4);
  ps.v.set(v, i * 3);
  ps.l[i] = ps.L[i] = life;
  ps.z[i] = size;
  ps.g[i] = grow;
  ps.k.set(c, i * 4);
}
export function puffs(dt: number) {
  const P = aP.array as Float32Array,
    C = aC.array as Float32Array,
    d = exp(-dt * 2.2);
  let live = 0;
  for (let i = 0; i < PN; i++) {
    const a = i * 4;
    if (ps.l[i] <= 0) {
      P[a + 3] = C[a + 3] = 0;
      continue;
    }
    live++;
    ps.l[i] -= dt;
    const t = clamp(1 - ps.l[i] / ps.L[i], 0, 1);
    for (let k = 0; k < 3; k++) {
      P[a + k] += ps.v[i * 3 + k] * dt;
      ps.v[i * 3 + k] *= d;
      C[a + k] = ps.k[a + k];
    }
    P[a + 3] = ps.z[i] + ps.g[i] * sqrt(t);
    C[a + 3] = ps.k[a + 3] * min(1, t * 9) * (1 - t) * (1 - t);
  }
  if (live || ps.live) aP.needsUpdate = aC.needsUpdate = true;
  ps.live = live;
  haze.visible = live > 0;
}
export function steam(n: number, [x, y, z]: number[], v: number[], s = 1) {
  if (CALM) return;
  const k = 0.1 + G.uRoom.value * 0.34;
  while (n--)
    puff(
      [x + rnd(0.3, -0.3), y + rnd(0.3, -0.3), z + rnd(0.3, -0.3)],
      v.map(a => a * rnd(1.3, 0.4) + rnd(1, -1)),
      rnd(2.2, 1),
      0.5 * s,
      rnd(4, 2) * s,
      [k * 0.8, k * 0.92, k, rnd(0.3, 0.12)],
    );
}
export const haze = new THREE.Mesh(pg, createPuffMat());
