/* ───────────── 飛行時的線條 ─────────────
   gust 掠過的氣流（低空）、lane 長程推進時兩旁拉長的光。 */
import * as THREE from './three';
import { CALM, GFX, QUALITY, TAU, V3, clamp, sstep } from './core';
import { camera, setStage } from './render';
import { createGustMat, createLaneMat } from '../tsl/craft/flight';
import { quadGeo, viewU } from './space';
import { rig } from './rig';
import { univ } from './universe';
import { flight } from './flight';

/* 掠地氣流：鏡頭周圍一箱細線，位置固定在星球上，所以速度越快拉得越長。只畫在比鏡頭低的地方：疊在星空上會像刮痕。熔岩星上是火星 */
export const gust = new (class {
  declare o: V3;
  declare p: V3;
  declare v: V3;
  declare d: V3;
  declare a: number;
  declare u: any;
  declare m: Mesh3;
  constructor(n = GFX === QUALITY.low ? 70 : 150) {
    const g = quadGeo(n),
      a = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) a[i] = Math.random();
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
    this.o = new V3();
    this.p = new V3();
    this.v = new V3();
    this.d = new V3();
    this.a = 0;
    this.u = {
      uO: { value: this.o },
      uV: { value: this.v },
      uS: { value: 0.3 },
      uA: { value: 0 },
      uC: { value: new V3(1, 1, 1) },
    };
    this.m = new THREE.Mesh(g, createGustMat(this.u));
    setStage(this.m, 5, true);
  }
  update(rd: number, k: number, alt: number) {
    this.a += (k - this.a) * (1 - Math.exp(-rd * 4));
    this.d.copy(camera.position).sub(this.p);
    this.p.copy(camera.position);
    this.m.visible = this.a > 0.02;
    if (!this.m.visible || rd <= 0) return;
    const S = (this.u.uS.value = clamp(alt * 3.2, 0.3, 1.2)),
      l = this.d.length();
    if (l < 0.2) {
      this.o.add(this.d);
      this.v.copy(this.d).multiplyScalar(Math.min(1 / 16 / rd, (S * 0.2) / (l + 1e-6)));
    }
    this.u.uA.value = this.a * 0.3;
    const p = univ.focus;
    if (p)
      p.lava
        ? this.u.uC.value.set(2.2, 0.75, 0.2)
        : this.u.uC.value.set(0.55 + p.atm[0] * 0.5, 0.6 + p.atm[1] * 0.5, 0.65 + p.atm[2] * 0.5);
  }
})();

/* 躍遷航道：機體四周往後飛的光條，越快拉得越長。航道的中心會跟著搖桿反向錯開，
   近的光條錯得多、遠的錯得少，所以游移時真的感覺得到自己在移動 */
export const lane = new (class {
  declare a: number;
  declare z: number;
  declare sp: number;
  declare vd: V3;
  declare u: any;
  declare m: Mesh3;
  constructor(n = GFX === QUALITY.low ? 110 : 300) {
    const g = quadGeo(n),
      a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // 一半聚成幾束、一半散開：有疏有密，才像氣流，不像下雨
      a[i * 4] = i % 2 ? Math.random() * TAU : (Math.floor(Math.random() * 11) + 0.5 * Math.random() ** 2) * (TAU / 11);
      a[i * 4 + 1] = Math.sqrt(Math.random());
      a[i * 4 + 2] = Math.random();
      a[i * 4 + 3] = Math.random();
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
    this.a = 0;
    this.z = 0;
    this.sp = 0;
    this.vd = new V3();
    this.u = {
      uX: { value: new V3() },
      uY: { value: new V3() },
      uZ: { value: new V3() },
      uO: { value: new THREE.Vector2() },
      uT: { value: 0 },
      uLen: { value: 1 },
      uRes: viewU.uRes,
      uA: { value: 0 },
    };
    this.m = new THREE.Mesh(g, createLaneMat(this.u));
    setStage(this.m, 5, true);
  }
  update(rd: number) {
    const R = rig,
      fl = R.mode === 'flight' ? Math.max(flight.burn, flight.dash > 0 ? 0.45 : 0) * sstep(0.12, 0.6, flight.h) : 0,
      w = fl > 0.02 ? null : R.w,
      on = fl > 0.02 || (R.mode === 'warp' && w && w.t > 0),
      x = fl > 0.02 ? fl * 0.55 : on ? (w.t < w.ta ? sstep(0, w.ta * 0.8, w.t) : sstep(0, w.T - w.ta, w.T - w.t)) : 0;
    this.a += ((on ? 0.25 + 0.75 * x : 0) - this.a) * (1 - Math.exp(-rd * (on ? 5 : 9)));
    this.m.visible = this.a > 0.01;
    if (!this.m.visible) return;
    const u = this.u;
    const dir = w ? w.dir : fl > 0.02 && R.vel.lengthSq() > 1e-9 ? this.vd.copy(R.vel).normalize() : null;
    if (dir) {
      u.uZ.value.copy(dir);
      u.uX.value.set(1, 0, 0).applyQuaternion(camera.quaternion).addScaledVector(dir, -u.uX.value.dot(dir)).normalize();
      u.uY.value.crossVectors(u.uX.value, dir);
    }
    this.sp += (0.12 + x * 1.5 - this.sp) * (1 - Math.exp(-rd * 4));
    u.uT.value = this.z = (this.z + this.sp * rd) % 1e3;
    u.uLen.value = (CALM ? 0.4 : 1) * (0.9 + x * 9);
    u.uA.value = this.a * (CALM ? 0.35 : 0.8);
    u.uO.value.set((R.wx || 0) * 0.85, (R.wy || 0) * 0.6);
  }
})();
