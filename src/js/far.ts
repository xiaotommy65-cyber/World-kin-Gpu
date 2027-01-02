/* ───────────── 遠方的行星 ───────────── */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { PI, typeOf } from './core';
import { bake, mapOpt, mapRT, setStage } from './render';
import { U, ring, ringMat, vec4s } from './planet';
import { sunLight } from './space';
import { createFarPlanetMat } from '../tsl/cosmos/far-planet';
import { univ } from './universe';

/* 遠方行星：固定十二個位子重複使用，換恆星系只換內容，所以不必重編著色器，貼圖數量也不會變。
   地表放在多層貼圖裡，一層一顆；全部的行星一次畫完，全部的星環也一次畫完 */
const SEATS = 12; // 最多 8 顆行星加 3 顆伴星；far-planet.frag 的陣列要一樣大
export const far = new (class {
  a = new THREE.WebGLArrayRenderTarget(512, 256, SEATS, mapOpt() as any);
  b = new THREE.WebGLArrayRenderTarget(512, 256, SEATS, mapOpt() as any);
  u = {
    tA: { value: this.a.texture },
    tB: { value: this.b.texture },
    uSun: { value: vec4s(SEATS) }, // 太陽方向、貼圖好了沒
    uAtL: { value: vec4s(SEATS) }, // 空氣顏色、岩漿
    uCiF: { value: vec4s(SEATS) }, // 城市燈火、裂紋
    uDd: { value: new Array(SEATS).fill(0) }, // 已經毀滅
    uSc: sunLight,
    tH: { value: null as any }, // 眼前伴星的巨行星：清楚的大張貼圖
    uHo: { value: new THREE.Vector4(-1, 1, 1, 0) }, // 坐在第幾個位子（-1 是沒有）、明暗、有沒有環
    uTime: U.uTime,
  };
  /** 大張貼圖現在畫的是誰 */
  big: { rt: RT; p: any } = { rt: mapRT(2048, 1024), p: null };
  seat = new THREE.InstancedBufferAttribute(new Float32Array(SEATS), 1);
  sun = new THREE.InstancedBufferAttribute(new Float32Array(SEATS * 3), 3);
  mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 64, 32).setAttribute('aSeat', this.seat),
    createFarPlanetMat(this.u),
    SEATS,
  );
  ring = new THREE.InstancedMesh(
    ring.geometry.clone().setAttribute('aSun', this.sun),
    ringMat({ uFade: { value: 1 }, uSunC: sunLight }, { FAR: 1 }),
    SEATS,
  );
  flat = new THREE.Matrix4().makeRotationX(-PI / 2);
  m = new THREE.Matrix4();
  constructor() {
    setStage(this.mesh, -1, true);
    setStage(this.ring, 1, true);
    this.ring.boundingSphere = new THREE.Sphere(); // 只用來決定和其他半透明的東西誰先畫
  }
  /** 這顆行星坐第 i 個位子。p.mesh 只記位置、大小與角度，本身不會畫 */
  sit(p: any, i: number) {
    p.seat = i;
    p.mesh = new THREE.Object3D();
    p.mesh.rotation.order = 'ZYX';
    const u = this.u;
    p.on = 0;
    u.uAtL.value[i].set(p.atm[0], p.atm[1], p.atm[2], p.lava);
    u.uCiF.value[i].set(...Sim.lampOf(p), 0);
    u.uDd.value[i] = 0;
  }
  bake(p: any) {
    bake(this.a, p, 0, 0, 1, p.seat);
    bake(this.b, p, 1, 0, 1, p.seat);
    p.on = 1;
  }
  /** 從伴星上看，巨行星佔滿半邊天，小貼圖會糊：另外畫一張大的，分幾幀做完 */
  *close(p: any) {
    if (this.big.p === p) return;
    this.big.p = null;
    for (let s = 0; s < 4; s++) {
      bake(this.big.rt, p, 0, s, 4);
      yield;
    }
    this.big.p = p;
  }
  /** 離開一顆星球時，把它現在的樣子記在位子上 */
  mark(p: any) {
    const s = p.st;
    this.u.uCiF.value[p.seat].w = s.dead ? 0 : Sim.cracked(s.integrity);
    this.u.uDd.value[p.seat] = s.dead ? 1 : 0;
  }
  /** 每幀：L 是看得到的行星，由遠到近（星環半透明，遠的要先畫） */
  put(L: any) {
    let n = 0;
    const H = this.big.p,
      h = this.u.uHo.value.setX(-1);
    if (H && H.star === univ.star && !H.st.dead) {
      const l = typeOf(H).look;
      h.set(H.seat, l.gain, l.gam, H.ring ? 1 : 0);
      this.u.tH.value = this.big.rt.texture;
    }
    L.forEach((p: any, i: number) => {
      const o = p.mesh,
        d = this.u.uSun.value[p.seat];
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      this.seat.array[i] = p.seat;
      d.set(-p.pos.x, -p.pos.y, -p.pos.z, 0).normalize().setW(p.on);
      if (!p.ring || p.st.dead) return;
      if (!n) this.ring.boundingSphere!.center.copy(o.position);
      this.sun.set([d.x, d.y, d.z], n * 3);
      this.ring.setMatrixAt(n++, this.m.multiplyMatrices(o.matrix, this.flat));
    });
    this.mesh.count = L.length;
    this.ring.count = n;
    this.mesh.visible = L.length > 0;
    this.ring.visible = n > 0;
    for (const a of [this.mesh.instanceMatrix, this.seat, this.ring.instanceMatrix, this.sun]) a.needsUpdate = true;
  }
})();
