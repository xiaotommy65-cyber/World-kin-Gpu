/* ───────────── 武器庫模型 ─────────────
   每種武器的原創 3D 模型：幾何、材質、棚燈全部由程式產生，沒有外部檔案。
   armory.get(id) 取得模型（原點置中、半徑約 1、長軸 +X 略朝前）；armory.tick(t) 推動動畫；
   armory.thumbAsync(id,px,renderer) 產生透明背景縮圖。輸出為線性 HDR，亮度大於 1 的部分交給遊戲泛光。
   作法：每件武器的靜態零件合併成一個網格，材質編號寫在頂點裡（建模器在 solid.ts）；另烘一張小型 3D 佔據格，
   片段著色器用它算環境遮蔽、主燈投影與反射遮擋，所以不需要燈光物件或陰影貼圖。 */
import * as THREE from './three';
import { armoryKit, armoryPal, armoryPool, armoryTmp } from './solid';
import { createArmoryGlowMat, createArmorySolidMat } from '../tsl/craft/armory';
import { armoryBox, armoryGrid } from './armory/grid';
import { armorySpec } from './armory/specs';
import { shoot } from './armory/thumb';

/* ── 對外介面 ── */
export const armory = {
  cache: {} as Record<string, THREE.Group>,
  thumbs: {} as Record<string, ReturnType<typeof shoot>>,
  u: {
    uT: { value: 0 },
    uPal: { value: armoryPal.map(p => new THREE.Vector4(p[0], p[1], p[2], p[3])) },
    uPar: { value: armoryPal.map(p => new THREE.Vector4(p[4], p[5], p[6], 0)) },
  },
  // 建立（只做一次）：外層群組給遊戲擺放，內層 root 負責置中、縮放與略朝前的姿態
  get(id: string) {
    if (this.cache[id]) return this.cache[id];
    const S = armorySpec[id],
      k = new armoryKit();
    S.build(k);
    const L = k.layers,
      V3 = THREE.Vector3,
      V4 = THREE.Vector4,
      g = armoryGrid(L.S),
      l = S.light,
      root = new THREE.Group(),
      out = new THREE.Group();
    const u = {
      ...this.u,
      uV2R: { value: new THREE.Matrix4() },
      uGl: { value: 1 },
      uGrid: { value: g.t },
      uG0: { value: g.g0 },
      uG1: { value: g.g1 },
      uH: { value: g.h },
      uFr: { value: new V4(...(S.frost || [0, 0, 0, 0])) },
      uLp: { value: [new V3(...l[0]), new V3(...l[2])] },
      uLc: { value: [new V3(...l[1]), new V3(...l[3])] },
    };
    const solid = createArmorySolidMat(u),
      glow = createArmoryGlowMat(u);
    const parts: Record<string, THREE.Mesh> = {};
    let R = 0,
      lo = [9, 9, 9],
      hi = [-9, -9, -9],
      tri = 0;
    for (const n in L) {
      const o = L[n];
      if (!o.m) continue;
      const b = new THREE.BufferGeometry(),
        A = THREE.BufferAttribute,
        E = n[0] === 'E',
        P = o.P,
        I = o.I.subarray(0, o.m);
      b.setAttribute('position', new A(P.slice(0, o.n * 3), 3));
      b.setAttribute('normal', new A(o.N.slice(0, o.n * 3), 3));
      b.setAttribute('aL', new A(o.L.slice(0, o.n * 3), 3));
      b.setAttribute('aT', new A(o.T.slice(0, o.n * 4), 4, true));
      b.setAttribute('aK', new A(Float32Array.from(o.K.subarray(0, o.n * 4)), 4));
      b.setIndex(new A(o.n > 65535 ? I.slice() : new Uint16Array(I), 1));
      tri += o.m / 3;
      const m = new THREE.Mesh(b, E ? glow : solid);
      m.name = n;
      m.frustumCulled = false;
      m.renderOrder = E ? 1 : 0;
      parts[n] = m;
      root.add(m);
      m.onBeforeRender = (_r, _s, c) => u.uV2R.value.multiplyMatrices(c.matrixWorldInverse, root.matrixWorld).invert();
      if (!E) armoryBox(o, lo, hi);
    }
    const c = lo.map((v, i) => (v + hi[i]) / 2);
    for (const n in L)
      if (n[0] !== 'E') {
        const o = L[n],
          P = o.P;
        for (let i = 0; i < o.n * 3; i += 3)
          R = Math.max(R, (P[i] - c[0]) ** 2 + (P[i + 1] - c[1]) ** 2 + (P[i + 2] - c[2]) ** 2);
      }
    R = Math.sqrt(R);
    const s = (S.size || 1) / R,
      e = new THREE.Euler(0, S.turn ?? -0.32, 0.07),
      q = new THREE.Quaternion().setFromEuler(e);
    root.scale.setScalar(s);
    root.quaternion.copy(q);
    root.position.set(-c[0] * s, -c[1] * s, -c[2] * s).applyQuaternion(q);
    out.add(root);
    out.name = 'armory-' + id;
    out.userData = { id, root, parts, u, tri, calls: Object.keys(parts).length, c, s };
    this.cache[id] = out;
    if (Object.keys(this.cache).length === Object.keys(armorySpec).length) {
      armoryTmp.a = null;
      for (const n in armoryPool) delete armoryPool[n];
    }
    this.pose(out, this.u.uT.value);
    return out;
  },
  pose(g: THREE.Group, t: number) {
    const d = g.userData,
      S = armorySpec[d.id];
    d.u.uGl.value = S.glow(t);
    for (const n in S.move) if (d.parts[n]) S.move[n](d.parts[n], t);
  },
  tick(t: number) {
    this.u.uT.value = t;
    for (const id in this.cache) this.pose(this.cache[id], t);
  },
  /** 透明背景的縮圖。畫布當場就有，像素要等 thumbAsync */
  thumb(id: string, px: number, r: THREE.WebGPURenderer) {
    const key = id + ':' + px,
      old = this.thumbs[key];
    if (old) return old;
    const g = this.get(id),
      T = this.u.uT.value;
    this.tick(1.6); // 一律拍同一個時刻的姿勢
    const shot = shoot(g, armorySpec[id].view, px, r);
    this.tick(T);
    return (this.thumbs[key] = shot);
  },
  thumbAsync(id: string, px = 128, r: THREE.WebGPURenderer) {
    return this.thumb(id, px, r).done;
  },
};
