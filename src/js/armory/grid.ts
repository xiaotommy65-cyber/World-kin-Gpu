/* ───────────── 武器的佔據格 ─────────────
   把模型灑點成一張小型 3D 貼圖，片段著色器用它算環境遮蔽、投影與反射遮擋。 */
import * as THREE from '../three';
import { type armoryBuf, armoryTmp } from '../solid';

export const armoryBox = (o: armoryBuf, lo: number[], hi: number[]) => {
  const P = o.P,
    e = o.n * 3;
  for (let k = 0; k < 3; k++) {
    let a = lo[k],
      b = hi[k];
    for (let i = k; i < e; i += 3) {
      const v = P[i];
      if (v < a) a = v;
      if (v > b) b = v;
    }
    lo[k] = a;
    hi[k] = b;
  }
};
/* ── 佔據格：把不透明網格灑點到約 65 格的 3D 貼圖。R＝薄殼密度（投影用），G＝模糊密度（環境遮蔽用）── */
export function armoryGrid(o: armoryBuf) {
  const P = o.P,
    I = o.I,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  armoryBox(o, lo, hi);
  const h = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 54,
    g0 = lo.map(v => v - 5.5 * h),
    [X, Y, Z] = [0, 1, 2].map(k => Math.ceil((hi[k] - lo[k]) / h) + 11),
    M = X * Y * Z,
    ih = 1 / h;
  if (!armoryTmp.a || armoryTmp.a[0].length < M) armoryTmp.a = [0, 1].map(() => new Float32Array(Math.max(M, 2e5)));
  let [A, Q] = armoryTmp.a;
  A.fill(0, 0, M);
  for (let i = 0; i < o.m; i += 3) {
    let a = I[i] * 3,
      b = I[i + 1] * 3,
      c = I[i + 2] * 3;
    const x0 = P[a],
      y0 = P[a + 1],
      z0 = P[a + 2],
      x1 = P[b],
      y1 = P[b + 1],
      z1 = P[b + 2],
      x2 = P[c],
      y2 = P[c + 1],
      z2 = P[c + 2],
      ab = (x0 - x1) * (x0 - x1) + (y0 - y1) * (y0 - y1) + (z0 - z1) * (z0 - z1),
      bc = (x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2) + (z1 - z2) * (z1 - z2),
      ca = (x2 - x0) * (x2 - x0) + (y2 - y0) * (y2 - y0) + (z2 - z0) * (z2 - z0);
    if (ab > bc && ab >= ca) {
      const t = a;
      a = c;
      c = t;
    } else if (ca > bc) {
      const t = a;
      a = b;
      b = t;
    } // 讓最長邊落在 a 的對面，細長三角形才不會過度取樣
    const ax = (P[a] - g0[0]) * ih,
      ay = (P[a + 1] - g0[1]) * ih,
      az = (P[a + 2] - g0[2]) * ih,
      bx = (P[b] - P[a]) * ih,
      by = (P[b + 1] - P[a + 1]) * ih,
      bz = (P[b + 2] - P[a + 2]) * ih,
      cx = (P[c] - P[a]) * ih,
      cy = (P[c + 1] - P[a + 1]) * ih,
      cz = (P[c + 2] - P[a + 2]) * ih,
      nx = by * cz - bz * cy,
      ny = bz * cx - bx * cz,
      nz = bx * cy - by * cx;
    const m = Math.ceil(Math.sqrt(bx * bx + by * by + bz * bz) * 0.8) || 1,
      n = Math.ceil(Math.sqrt(cx * cx + cy * cy + cz * cz) * 0.8) || 1,
      w = (0.55 * Math.sqrt(nx * nx + ny * ny + nz * nz)) / (m * n);
    for (let u = 0; u < m; u++)
      for (let v = 0; v < n; v++) {
        let s = (u + 0.5) / m,
          t = (v + 0.5) / n;
        if (s + t > 1) {
          s = 1 - s;
          t = 1 - t;
        }
        A[((ax + bx * s + cx * t) | 0) + X * (((ay + by * s + cy * t) | 0) + Y * ((az + bz * s + cz * t) | 0))] += w;
      }
  }
  for (let i = 0; i < M; i++) if (A[i] > 1) A[i] = 1;
  // 可分離模糊；四周留白為零，跨行讀到的也是零，不必判斷邊界
  const D = new Uint8Array(M * 2),
    blur = (a: number, b: number, c: number, d: number, e: number) => {
      for (const t of [1, X, X * Y]) {
        Q.fill(0, 0, M);
        const n = M - 4 * t;
        if (c)
          for (let i = 4 * t; i < n; i++)
            Q[i] =
              A[i] * a +
              (A[i - t] + A[i + t]) * b +
              (A[i - 2 * t] + A[i + 2 * t]) * c +
              (A[i - 3 * t] + A[i + 3 * t]) * d +
              (A[i - 4 * t] + A[i + 4 * t]) * e;
        else for (let i = 4 * t; i < n; i++) Q[i] = A[i] * a + (A[i - t] + A[i + t]) * b;
        [A, Q] = [Q, A];
      }
    };
  blur(0.5, 0.25, 0, 0, 0);
  for (let i = 0; i < M; i++) D[i * 2] = A[i] * 255;
  blur(0.2, 0.16, 0.12, 0.08, 0.04);
  for (let i = 0; i < M; i++) D[i * 2 + 1] = Math.min(255, A[i] * 510);
  const t = new THREE.Data3DTexture(D, X, Y, Z);
  t.format = THREE.RGFormat;
  t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return { t, g0: new THREE.Vector3(...g0), g1: new THREE.Vector3(ih / X, ih / Y, ih / Z), h };
}
