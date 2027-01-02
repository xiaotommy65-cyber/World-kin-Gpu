/* ───────────── 改裝所裡的機甲骨架與姿勢 ───────────── */
import * as THREE from '../three';
import type { Rgb } from '../../data/paints';
import { clamp } from '../core';
import { mecha } from '../mecha';
import { RACK, rack } from '../rack';
import { frames } from '../frames';
import { ship } from '../ship';
import { M4, bones, v3, sin, abs, cos, max } from './gear';

/* ── 骨架 ── 關節照遊戲裡的機甲複製一份，姿勢另外擺（站、低頭、蹲、飛），不會動到遊戲裡的 */
const J: Record<string, THREE.Group> = {};
export let at: { j?: THREE.Object3D; m?: M4; dad?: number; hide?: boolean }[] = [],
  plates: number[] = [];
export function skeleton() {
  const src = mecha.J as Record<string, THREE.Object3D>,
    name = new Map(Object.entries(src).map(([k, o]) => [o, k]));
  for (const k in src) {
    const o = (J[k] ||= new THREE.Group());
    o.position.copy(src[k].position);
    o.rotation.order = src[k].rotation.order;
    o.rotation.set(0, 0, 0);
  }
  for (const k in src) {
    const dad = name.get(src[k].parent!);
    if (dad) J[dad].add(J[k]);
  }
  const arm = RACK as any;
  at = bones.map((_, i) => {
    const dad = mecha.PA[i];
    if (dad != null) return { dad };
    if (i === 0) {
      const o = mecha.B[0] as THREE.Object3D;
      o.updateWorldMatrix(true, false);
      return { j: J.chest, m: new M4().copy(src.chest.matrixWorld).invert().multiply(o.matrixWorld) };
    }
    if (i > 7) return { j: J[name.get(mecha.B[i])!], hide: i === 19 }; // 19 號是光刃，收著
    // 1–7 號是武器零件，掛在收起來的位置。彈艙收在頭的兩旁時會遮住輪廓，就先卸下
    const pod = i === 4 || i === 5,
      [f, p, r, s] = (pod ? arm.laser : arm.missile).p[i],
      m = new M4().compose(
        v3(...(p as Rgb)),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r as Rgb))),
        v3(s, s, s),
      ),
      c = (rack.C as any)[i] as Rgb;
    return {
      j: f === 'P' ? J.pel : J.chest,
      m: m.multiply(new M4().makeTranslation(-c[0], -c[1], -c[2])),
      hide: pod && p[1] > 0.1,
    };
  });
  // 一個部位有幾片板件：同一片的頂點連在一起，材質編號與深淺都一樣
  const A = frames.base.attributes,
    B = A.aB,
    M = A.aM;
  plates = Array(46).fill(0);
  for (let i = 0; i < ship.span[1][1]; i++)
    if (!i || M.getX(i) !== M.getX(i - 1) || B.getX(i) !== B.getX(i - 1)) plates[B.getX(i)]++;
}
/** c 蹲多低 h 低頭 f 飛行，都是 0–1 */
export function pose(t: number, c: number, h: number, f: number) {
  const br = sin(t * 1.2),
    th = abs(J.shL.position.y),
    sh = abs(J.anL.position.y),
    ax = 0.05 + c * 0.78 - f * 0.22,
    kn = -Math.asin(clamp((th * sin(ax)) / sh, -0.98, 0.98)) - ax - f * 0.4,
    az = 0.085 + c * 0.05,
    a0 = 0.05 + c * 0.78;
  // 腳底永遠貼在台上：髖關節的高度由兩段腿的長度與角度推出來
  J.root.position.y = (th * cos(a0) + sh * cos(Math.asin(clamp((th * sin(a0)) / sh, -0.98, 0.98)))) * cos(az) + 0.0375;
  J.root.rotation.set(-f * 1.25, 0, 0);
  J.waist.rotation.set(-c * 0.3 + br * 0.004, 0, 0);
  J.chest.rotation.set(-0.03 - c * 0.22 + br * 0.007, 0, 0);
  J.head.rotation.set(-h * 0.3 + c * 0.42 + f * 0.95 + br * 0.006, 0, 0);
  for (const [k, d] of [
    ['L', -1],
    ['R', 1],
  ] as [string, number][]) {
    J['up' + k].rotation.set(-0.02 - c * 0.55 - f * 0.35, 0, d * (0.2 + br * 0.006 + c * 0.16 + f * 0.05));
    J['fo' + k].rotation.set(0.2 + c * 0.35, 0, 0);
    J['pa' + k].rotation.set(0, 0, d * (0.06 + c * 0.05));
    J['th' + k].rotation.set(ax, -d * 0.1, d * az);
    J['sh' + k].rotation.set(kn, 0, 0);
    J['an' + k].rotation.set(-(ax + kn) * (1 - f) - f * 0.7, 0, -d * az);
    J['to' + k].rotation.x = -f * 0.3;
    J['kf' + k].rotation.x = max(0, (ax - 0.12) * 0.82);
    J['ks' + k].rotation.set(ax * 0.3, 0, d * 0.03);
    J['fi' + k].rotation.x = 0.28;
    J['ti' + k].rotation.x = 0.36;
    J['tu' + k].rotation.x = 0.2;
  }
  J.root.updateMatrixWorld(true);
  at.forEach((a, i) => {
    if (!a.j) return;
    if (a.hide) return void bones[i].makeScale(0, 0, 0);
    bones[i].copy(a.j.matrixWorld);
    if (a.m) bones[i].multiply(a.m);
  });
  at.forEach((a, i) => a.dad != null && bones[i].copy(bones[a.dad]));
}
