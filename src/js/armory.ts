/* ───────────── 武器庫模型 ─────────────
   每種武器的原創 3D 模型：幾何、材質、棚燈全部由程式產生，沒有外部檔案。
   armory.get(id) 取得模型（原點置中、半徑約 1、長軸 +X 略朝前）；armory.tick(t) 推動動畫；
   armory.thumb(id,px,renderer) 產生透明背景縮圖。輸出為線性 HDR，亮度大於 1 的部分交給遊戲泛光。
   作法：每件武器的靜態零件合併成一個網格，材質編號寫在頂點裡（建模器在 solid.ts）；另烘一張小型 3D 佔據格，
   片段著色器用它算環境遮蔽、主燈投影與反射遮擋，所以不需要燈光物件或陰影貼圖。 */
import * as THREE from './three';
import { armoryKit, armoryPal, armoryPool, armoryTmp } from './solid';
import { createArmoryGlowMat, createArmorySolidMat, createArmoryThumbMat } from '../tsl/craft/armory';
import { armoryBox, armoryGrid } from './armory/grid';
import { armorySpec } from './armory/specs';

/* ── 對外介面 ── */
export const armory = {
  stage: undefined as any,
  cache: {} as Record<string, any>,
  thumbs: {} as Record<string, any>,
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
    const parts: Record<string, any> = {};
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
  pose(g: any, t: number) {
    const d = g.userData,
      S = armorySpec[d.id];
    d.u.uGl.value = S.glow(t);
    for (const n in S.move) if (d.parts[n]) S.move[n](d.parts[n], t);
  },
  tick(t: number) {
    this.u.uT.value = t;
    for (const id in this.cache) this.pose(this.cache[id], t);
  },
  // 縮圖：獨立場景、4 倍超取樣＋MSAA，自動取景填滿畫面，再於著色器內縮小、泛光、色調映射
  thumb(id: string, px: any, r: any) {
    const key = id + ':' + px;
    if (this.thumbs[key]) return this.thumbs[key];
    const g = this.get(id),
      d = g.userData,
      root = d.root,
      S = armorySpec[id],
      T = this.u.uT.value,
      ss = px > 160 ? 3 : px > 64 ? 4 : 6,
      W = px * ss;
    const st = (this.stage ??= (() => {
      const scene = new THREE.Scene(),
        hold = new THREE.Group(),
        cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20),
        qs = new THREE.Scene(),
        qg = new THREE.PlaneGeometry(2, 2);
      scene.add(hold);
      cam.position.z = 5.2;
      const mat = createArmoryThumbMat({ t: { value: null }, uN: { value: 1 }, uP: { value: 1 } });
      const m = new THREE.Mesh(qg, mat);
      m.frustumCulled = false;
      qs.add(m);
      return { scene, hold, cam, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1), mat };
    })());
    // 保存渲染器狀態
    const rt = r.getRenderTarget(),
      fc = r.getActiveCubeFace(),
      ml = r.getActiveMipmapLevel(),
      ca = r.getClearAlpha(),
      cc = r.getClearColor(new THREE.Color()),
      ac = r.autoClear;
    const A = new THREE.WebGLRenderTarget(W, W, {
        type: THREE.HalfFloatType,
        samples: 4,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      }),
      B = new THREE.WebGLRenderTarget(px, px, { depthBuffer: false });
    this.tick(1.6);
    const keep = { p: root.position.clone(), q: root.quaternion.clone() };
    st.hold.add(root);
    root.quaternion.setFromEuler(new THREE.Euler(S.view[1], S.view[0], S.view[2], 'XYZ'));
    root.position.set(-d.c[0] * d.s, -d.c[1] * d.s, -d.c[2] * d.s).applyQuaternion(root.quaternion);
    st.scene.updateMatrixWorld(true);
    const cam = st.cam;
    cam.coordinateSystem = r.coordinateSystem;
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    {
      // 以投影後的外框重新取景
      const v = new THREE.Vector3();
      let x0 = 9,
        x1 = -9,
        y0 = 9,
        y1 = -9;
      for (const n in d.parts)
        if (n[0] !== 'E') {
          const m = d.parts[n],
            a = m.geometry.attributes.position;
          for (let i = 0; i < a.count; i += 3) {
            v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(cam);
            x0 = Math.min(x0, v.x);
            x1 = Math.max(x1, v.x);
            y0 = Math.min(y0, v.y);
            y1 = Math.max(y1, v.y);
          }
        }
      const k = 1.9 / Math.max(x1 - x0, y1 - y0);
      const M = new THREE.Matrix4().set(
        k,
        0,
        0,
        (-(x0 + x1) / 2) * k,
        0,
        k,
        0,
        (-(y0 + y1) / 2) * k,
        0,
        0,
        1,
        0,
        0,
        0,
        0,
        1,
      );
      cam.projectionMatrix.premultiply(M);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    }
    r.autoClear = true;
    r.setClearColor(0, 0);
    r.setRenderTarget(A);
    r.clear();
    r.render(st.scene, cam);
    const U = st.mat.uniforms;
    U.t.value = A.texture;
    U.uN.value = ss;
    U.uP.value = px;
    r.setRenderTarget(B);
    r.render(st.qs, st.qc);
    // 還原場景與渲染目標（先取得非同步讀回 Promise，WebGPU 與 WebGL2 皆適用）
    const readP = r.readRenderTargetPixelsAsync(B, 0, 0, px, px);
    g.add(root);
    root.position.copy(keep.p);
    root.quaternion.copy(keep.q);
    g.updateMatrixWorld(true);
    U.t.value = null;
    this.tick(T);
    r.setRenderTarget(rt, fc, ml);
    r.setClearColor(cc, ca);
    r.autoClear = ac;
    const cv = document.createElement('canvas');
    cv.width = cv.height = px;
    const fill = readP.then((raw: any) => {
      const buf = raw instanceof Uint8Array ? raw : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      const x = cv.getContext('2d')!,
        im = x.createImageData(px, px);
      const flipY = !(r as any).backend?.isWebGPUBackend;
      for (let y = 0; y < px; y++) {
        const sy = flipY ? px - 1 - y : y;
        im.data.set(buf.subarray(sy * px * 4, (sy + 1) * px * 4), y * px * 4);
      }
      x.putImageData(im, 0, 0);
      A.dispose();
      B.dispose();
      return cv;
    });
    (cv as any)._ready = fill;
    return (this.thumbs[key] = cv);
  },
  async thumbAsync(id: any, px = 128, r: any) {
    const cv = this.thumb(id, px, r);
    if ((cv as any)._ready) await (cv as any)._ready;
    return cv;
  },
};
