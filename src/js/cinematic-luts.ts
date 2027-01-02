/* ───────────── Phase 2E #1：程序化 32³ 電影 3D LUT（延遲載入，0 額外下載） ─────────────
   只有 ?look=film 才在 CPU 生成一次（< 4ms）：
   32³ Kodak 2383 / Interstellar 風格 3D LUT：保持純黑太空、深藍冷暗陰影、暖金中亮部、自然肩部滾降 */
import * as THREE from './three';
import { aaaCfg, aaaU } from './aaa';

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smooth(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function buildFilmicLut3D(): THREE.Data3DTexture {
  const N = 32;
  const data = new Uint8Array(N * N * N * 4);
  let p = 0;

  for (let b = 0; b < N; b++) {
    const bv = b / (N - 1);
    for (let g = 0; g < N; g++) {
      const gv = g / (N - 1);
      for (let r = 0; r < N; r++) {
        const rv = r / (N - 1);
        const l = 0.2126 * rv + 0.7152 * gv + 0.0722 * bv;

        // 保持純黑（l 接近 0 時不抬黑），暗部微偏電影鈷青、中亮部微暖象牙金
        const shadowW = smooth(0.01, 0.22, l) * (1 - smooth(0.28, 0.62, l));
        const hiW = smooth(0.32, 0.85, l);

        // 柔和 S 曲線對比（維持高光肩部自然滾降，防洋紅／死白溢色）
        const sCurve = (x: number) => {
          const c = x * x * (3 - 2 * x);
          return x + (c - x) * 0.22;
        };

        let R = sCurve(rv);
        let G = sCurve(gv);
        let B = sCurve(bv);

        R *= 1 - 0.032 * shadowW + 0.042 * hiW;
        G *= 1 + 0.008 * shadowW + 0.014 * hiW;
        B *= 1 + 0.048 * shadowW - 0.028 * hiW;

        // 輕微電影感色彩濃度保護（過高飽和處略收斂）
        const mx = Math.max(R, G, B);
        const mn = Math.min(R, G, B);
        const sat = mx - mn;
        const satKeep = 1 - 0.14 * smooth(0.62, 1.0, sat) * smooth(0.55, 1.0, l);
        const l2 = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        R = l2 + (R - l2) * satKeep;
        G = l2 + (G - l2) * satKeep;
        B = l2 + (B - l2) * satKeep;

        data[p++] = Math.round(clamp01(R) * 255);
        data[p++] = Math.round(clamp01(G) * 255);
        data[p++] = Math.round(clamp01(B) * 255);
        data[p++] = 255;
      }
    }
  }

  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** 用得到才建：色表只有 ?look=film 用 */
export function initCinematicLuts() {
  const lut = aaaCfg.lut3d && aaaU.uLook.value > 0;
  if (lut) aaaU.tLut3D.value ||= buildFilmicLut3D();
  aaaU.uLutOn.value = lut ? 1 : 0;
}
