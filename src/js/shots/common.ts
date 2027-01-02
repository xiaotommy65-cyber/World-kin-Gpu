/* ───────────── 各種武器共用的：出手聲、金屬彈體、畫面扭曲的中心 ───────────── */
import * as THREE from '../three';
import { PI, V3, rnd } from '../core';
import { SUN, camera, eye, post } from '../render';
import { link, prong } from '../tether';
import { Crowd } from '../crowd';
import { sfx } from '../sound';
import { createMetalProjectileMat } from '../../tsl/combat/weapons';

// 出手那一聲，每把武器不同；命中的聲音另外放。小行星是開門丟進來的，所以是躍遷聲
const LAUNCH: Record<string, [string, any]> = {
  missile: ['boost', { rate: 1.2, gain: 0.5 }],
  asteroid: ['jump', { offset: 0.77, rate: 1.4, gain: 0.3, dur: 1.2 }],
  antimatter: ['boost', { rate: 0.7, gain: 0.7 }],
  blackhole: ['dash', { rate: 0.7, gain: 0.4 }],
  rod: ['dash', { rate: 1.4, gain: 0.5, dur: 0.55 }],
  cutter: ['blade', { rate: 0.8, gain: 0.6 }],
  quake: ['rack', { rate: 0.7, gain: 0.7 }],
  blade: ['dash', { rate: 1.42, gain: 0.2, dur: 0.4 }],
};
// 小子彈打在地面：只取爆炸最前面那一下，不靠加速
export const dirt = (w: V3, big: boolean) =>
  sfx.play('missile', { gain: big ? 0.4 : 0.24, rate: rnd(1.25, 1.42), dur: 0.16, tag: 'dirt', at: w });
export const launch = (id: string) => sfx.play(...LAUNCH[id]);
export const camAxes = () => {
  const e = camera.matrixWorld.elements;
  return [new V3(e[0], e[1], e[2]), new V3(e[4], e[5], e[6])];
};
/* 金屬彈體：飛彈、反物質彈的核與兩圈環、軌道棒、抓鉤的爪與鏈節 */
const vec3s = (L: any) => L.map((c: any) => new V3(...(c as [number, number, number])));
export const metals = new Crowd(
  [
    new THREE.CylinderGeometry(0.0012, 0.0075, 0.05, 8).translate(0, 0.01, 0),
    new THREE.OctahedronGeometry(0.02, 0),
    new THREE.TorusGeometry(0.036, 0.0028, 8, 36),
    new THREE.TorusGeometry(0.046, 0.0028, 8, 36),
    new THREE.CylinderGeometry(0.0035, 0.0075, 0.34, 10),
    prong(),
    link(),
  ],
  createMetalProjectileMat({
    uSunW: { value: SUN },
    // 本色與邊緣的光
    uC: {
      value: vec3s([
        [0.55, 0.58, 0.56],
        [0.05, 0.05, 0.09],
        [0.3, 0.32, 0.4],
        [0.3, 0.32, 0.4],
        [0.5, 0.5, 0.55],
        [0.34, 0.36, 0.4],
        [0.3, 0.32, 0.36],
      ]),
    },
    uG: {
      value: vec3s([
        [0.25, 0.1, 0.02],
        [0.9, 0.7, 3.6],
        [0.35, 0.3, 1.3],
        [0.35, 0.3, 1.3],
        [1.6, 1, 0.5],
        [0.1, 0.24, 0.42],
        [0.16, 0.42, 0.75],
      ]),
    },
  }),
  128,
);

export const metal = (kind: number) => metals.part(kind);
export const pinch = {
  w: 0,
  p: new V3(),
  r: 0.3,
  set(p: any, w: number, r: number) {
    this.p.copy(p);
    this.w = w;
    this.r = r;
  },
  update(rd: number) {
    this.w *= Math.exp(-rd * 9);
    if (Math.abs(this.w) < 0.002) this.w = 0;
    const s = toScreen(this.p, this.r);
    post.comp.uniforms.uPinch.value.set(s.x, s.y, s.z, this.w);
  },
};
export const _s = new V3();
export function toScreen(p: any, r: number) {
  const cam = eye.cam,
    d = p.distanceTo(cam.position);
  _s.copy(p).project(cam);
  return { x: _s.x * 0.5 + 0.5, y: _s.y * 0.5 + 0.5, z: r / (2 * d * Math.tan((cam.fov * PI) / 360)) };
}
