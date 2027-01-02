/* ───────────── 改裝所共用：數學小工具、著色器參數、畫布與鏡頭 ───────────── */
import * as THREE from '../three';
import { PAINTS } from '../../data/paints';
import { V3 } from '../core';
import { fill } from '../paint';
import { U } from '../planet';
import { post } from '../render';

export const { min, max, sin, cos, abs, exp, hypot, round, sqrt } = Math;
export type M4 = THREE.Matrix4;
export type V = THREE.Vector3;
export const M4 = THREE.Matrix4,
  v3 = (x = 0, y = 0, z = 0) => new V3(x, y, z) as V,
  four = (n = 4) => Array.from({ length: n }, () => new THREE.Vector4()),
  rnd = (a = 1, b = 0) => b + Math.random() * (a - b),
  /** 每秒靠近多少：和幀率無關 */
  ease = (dt: number, k: number) => 1 - exp(-dt * k);

/* ── 共用的輸入 ── */
export const u = <T>(value: T) => ({ value });
export const bones = Array.from({ length: 46 }, () => new M4()),
  rigB = Array.from({ length: 46 }, () => new M4());
const RTO = { type: THREE.HalfFloatType };
export const SHN = 1024,
  shRT = new THREE.RenderTarget(SHN, SHN, { ...RTO, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
  rtMir = new THREE.RenderTarget(4, 4, { ...RTO, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
  rtMain = new THREE.RenderTarget(4, 4, { ...RTO, samples: 4 });
export const G = {
  uTime: u(0),
  uOn: u(0),
  uRoom: u(1),
  uScanY: u(-9),
  uScan: u(0),
  uWall: u(1),
  uSceneA: u(0),
  uSceneB: u(0),
  uSceneK: u(0),
  uKeyD: u(v3(0, 1, 0)),
  uKeyC: u(v3()),
  uSkyC: u(v3()),
  uGndC: u(v3()),
  uWallC: u(v3()),
  tN: U.tN,
  tSh: u(shRT.texture),
  uShW: u(new M4()),
  uE0: u(v3()),
  uE1: u(v3()),
  uC0: u(four()),
  uP0: u(four()),
  uC1: u(four()),
  uP1: u(four()),
  uEye: u(0.2),
  uEm: u(0.5),
  uWet: u(0),
};
export const N = PAINTS.length;
/** 漆片有自己的燈：不管試光切到哪，片子的顏色都看得清楚 */
export const GC = {
  ...G,
  uOn: u(1),
  uRoom: u(1),
  uScan: u(0),
  uWall: u(1),
  uKeyD: u(v3(-0.35, 0.6, 0.75).normalize()),
  uKeyC: u(v3(1.8, 1.9, 2)),
  uSkyC: u(v3()),
  uGndC: u(v3()),
  uWallC: u(v3()),
  uC1: u(four(N * 4)),
  uP1: u(four(N * 4)),
  uChM: u(Array.from({ length: N }, () => new M4())),
  uChR: u(four(N)),
};
PAINTS.forEach((p, i) => fill(p, GC.uC1.value.slice(i * 4), GC.uP1.value.slice(i * 4)));
export const DK = { uTall: u(1), uDeck: u(1) },
  FN = {
    t: u(rtMain.texture),
    b: post.mips.length ? u(post.mips[0].texture) : u(null),
    uFlash: u(0),
    uDim: u(0),
    uAsp: u(1),
    uTime: G.uTime,
  };
export const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 1200),
  flat = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1),
  mechM = new M4(),
  shM = u(new M4());
