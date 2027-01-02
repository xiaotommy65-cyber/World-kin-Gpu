/* ───────────── 武器縮圖 ─────────────
   獨立場景、3～6 倍超取樣＋MSAA，自動取景填滿畫面，再於著色器內縮小、泛光、色調映射。背景透明。 */
import * as THREE from '../three';
import { createArmoryThumbMat } from '../../tsl/craft/armory';

// 攝影棚：第一次拍才建，之後共用
let stage: ReturnType<typeof build> | undefined;
const build = () => {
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
};

/** 拍一件已經擺好姿勢的模型。畫布當場就有，done 之後才有內容；模型與渲染器的狀態都會還原 */
export function shoot(g: THREE.Group, view: number[], px: number, r: THREE.WebGPURenderer) {
  const d = g.userData,
    root = d.root,
    ss = px > 160 ? 3 : px > 64 ? 4 : 6,
    W = px * ss,
    st = (stage ??= build());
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
  const keep = { p: root.position.clone(), q: root.quaternion.clone() };
  st.hold.add(root);
  root.quaternion.setFromEuler(new THREE.Euler(view[1], view[0], view[2], 'XYZ'));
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
  return { cv, done: fill };
}
