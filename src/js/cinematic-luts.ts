/* ───────────── Phase 2E #1：程序化 32³ 電影 3D LUT 與光學鏡頭微塵（延遲載入，0 額外下載） ─────────────
   僅於 WebGPU AAA 載入 post-aaa.ts 時在 CPU 一次性生成（< 4ms）：
   1) 32³ Kodak 2383 / Interstellar 風格 3D LUT：保持純黑太空、深藍冷暗陰影、暖金中亮部、自然肩部滾降
   2) 256² 光學鏡頭微塵與六角散景斑點：僅於強光爆發或太陽掃過鏡頭時微微浮現 */
import * as THREE from './three';
import { aaaCfg, aaaU } from './aaa';

let built = false;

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

function buildLensDirtTex(): THREE.DataTexture {
  const S = 256;
  const buf = new Float32Array(S * S);

  // 確定性種子亂數，避免各裝置表現不一致
  let seed = 902107;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };

  // 64 顆柔和散景微斑＋少量細微指紋光學暈
  for (let i = 0; i < 68; i++) {
    const cx = rnd() * S;
    const cy = rnd() * S;
    const rad = i < 16 ? 18 + rnd() * 34 : 3 + rnd() * 11;
    const amp = i < 16 ? 0.08 + rnd() * 0.1 : 0.12 + rnd() * 0.24;
    const invR = 1 / rad;
    const x0 = Math.max(0, Math.floor(cx - rad));
    const x1 = Math.min(S - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad));
    const y1 = Math.min(S - 1, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) * invR;
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) * invR;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        const d = Math.sqrt(d2);
        // 散景環形微亮邊緣（真實光學灰塵繞射感）
        const bokeh = (1 - d * d) * (0.65 + 0.55 * smooth(0.45, 0.85, d));
        buf[y * S + x] += amp * bokeh;
      }
    }
  }

  // 細微星點粉塵
  for (let i = 0; i < 240; i++) {
    const x = Math.floor(rnd() * S);
    const y = Math.floor(rnd() * S);
    buf[y * S + x] += 0.16 + rnd() * 0.26;
  }

  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    // 壓低上限至 0.48，確保暗空絕對純黑不霧濛
    const v = clamp01(buf[i]) * 0.48;
    const r = Math.round(clamp01(v * 1.06) * 255);
    const g = Math.round(clamp01(v * 1.0) * 255);
    const b = Math.round(clamp01(v * 0.94) * 255);
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function initCinematicLuts() {
  if (!built) {
    built = true;
    aaaU.tLut3D.value = buildFilmicLut3D();
    aaaU.tLensDirt.value = buildLensDirtTex();
  }
  aaaU.uLutOn.value = aaaCfg.lut3d ? 1 : 0;
  aaaU.uDirtOn.value = aaaCfg.lensDirt ? 1 : 0;
}
