/* ───────────── D1：WebGPU Compute Shader 2D FFT 物理海洋控制器 ─────────────
   CPU 端僅在啟動時生成一次 Phillips/JONSWAP 初始頻譜 h0（< 3ms），
   每幀透過 gpuCompute.dispatch 執行 16 道 Compute Pass，輸出可無縫平鋪的 128×128 RGBA16Float 動態海浪場。
   WebGL2 降級後端或 ?legacy=1 時完全不啟動，維持零額外開銷。 */
import * as THREE from './three';
import { GFX } from './core';
import { aaa, aaaU } from './aaa';
import { gpuCompute } from './compute';
import {
  OCEAN_COUNT,
  OCEAN_HALF,
  OCEAN_N,
  OCEAN_PATCH_L,
  createOceanFFTCompute,
  type OceanFFTNodes,
} from '../tsl/cosmos/ocean-fft';

function buildOceanSpectrumH0(): Float32Array {
  const G = 9.81;
  const U10 = 16.5;
  const Lp = (U10 * U10) / G;
  const A = 1.05e-5; // 實測校正：hRMS ≈ 1.7m、sRMS ≈ 0.23、Jacobian foam ≈ 7–10%
  const lSmall = 0.35;
  const wx = 0.82;
  const wz = 0.57;
  const wLen = Math.hypot(wx, wz);
  const wnx = wx / wLen;
  const wnz = wz / wLen;

  let seed = 133742;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
  const gauss = (): [number, number] => {
    const u1 = Math.max(rnd(), 1e-7);
    const u2 = rnd();
    const r = Math.sqrt(-2 * Math.log(u1));
    const a = 2 * Math.PI * u2;
    return [r * Math.cos(a), r * Math.sin(a)];
  };

  const base = new Float32Array(OCEAN_COUNT * 2);
  for (let iy = 0; iy < OCEAN_N; iy++) {
    const mz = iy < OCEAN_HALF ? iy : iy - OCEAN_N;
    const kz = (2 * Math.PI * mz) / OCEAN_PATCH_L;
    for (let ix = 0; ix < OCEAN_N; ix++) {
      const mx = ix < OCEAN_HALF ? ix : ix - OCEAN_N;
      const kx = (2 * Math.PI * mx) / OCEAN_PATCH_L;
      const k2 = kx * kx + kz * kz;
      if (k2 < 1e-8) continue;
      const k = Math.sqrt(k2);
      const kw = (kx * wnx + kz * wnz) / k;
      const spread = 0.22 + 0.78 * Math.pow(Math.max(kw, 0), 2);
      const backDamp = kw < 0 ? 0.22 : 1.0;
      const kl = k * Lp;
      const P = ((A * Math.exp(-1 / (kl * kl))) / (k2 * k2)) * spread * backDamp * Math.exp(-k2 * lSmall * lSmall);
      const amp = Math.sqrt(P * 0.5);
      const [gr, gi] = gauss();
      const idx = (iy * OCEAN_N + ix) * 2;
      base[idx] = gr * amp;
      base[idx + 1] = gi * amp;
    }
  }

  // 打包 (h0(k).re, h0(k).im, h0(-k).re, -h0(-k).im) 減少 evolve Pass 一半記憶體讀取
  const packed = new Float32Array(OCEAN_COUNT * 4);
  for (let iy = 0; iy < OCEAN_N; iy++) {
    const iyN = (OCEAN_N - iy) & (OCEAN_N - 1);
    for (let ix = 0; ix < OCEAN_N; ix++) {
      const ixN = (OCEAN_N - ix) & (OCEAN_N - 1);
      const i0 = (iy * OCEAN_N + ix) * 2;
      const i1 = (iyN * OCEAN_N + ixN) * 2;
      const o = (iy * OCEAN_N + ix) * 4;
      packed[o] = base[i0];
      packed[o + 1] = base[i0 + 1];
      packed[o + 2] = base[i1];
      packed[o + 3] = -base[i1 + 1];
    }
  }
  return packed;
}

export const oceanFFT = {
  ready: false,
  failed: false,
  tex: null as any,
  nodes: null as OceanFFTNodes | null,
  lastTime: -1,

  init(): boolean {
    if (this.ready) return true;
    if (this.failed || !aaa.on || !gpuCompute.supported) return false;
    const StorageTex = (THREE as any).StorageTexture;
    if (!StorageTex) {
      this.failed = true;
      return false;
    }
    try {
      const h0Spec = gpuCompute.createFloatBuffer(OCEAN_COUNT, 4);
      h0Spec.array.set(buildOceanSpectrumH0());
      const bufASpec = gpuCompute.createFloatBuffer(OCEAN_COUNT, 4);
      const bufBSpec = gpuCompute.createFloatBuffer(OCEAN_COUNT, 4);
      const foamSpec = gpuCompute.createFloatBuffer(OCEAN_COUNT, 1);

      // 必須使用 HalfFloatType（rgba16float）才支援 WebGPU 硬體線性過濾與 Mipmap
      const tex = new StorageTex(OCEAN_N, OCEAN_N);
      tex.type = THREE.HalfFloatType;
      tex.format = THREE.RGBAFormat;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.mipmapsAutoUpdate = true;
      tex.anisotropy = Math.min(GFX.aniso || 4, 8);
      tex.needsUpdate = true;

      this.tex = tex;
      this.nodes = createOceanFFTCompute(h0Spec.attr, bufASpec.attr, bufBSpec.attr, foamSpec.attr, tex);
      aaaU.tOcean.value = tex;
      aaaU.uOceanFFT.value = 1;
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('Ocean FFT compute init skipped:', err);
      this.failed = true;
      aaaU.uOceanFFT.value = 0;
      return false;
    }
  },

  update(time: number, dt: number, active: boolean) {
    if (!aaa.on || !gpuCompute.supported || !active) return;
    if (!this.init() || !this.nodes) return;
    const t = Number.isFinite(time) ? time : 0;
    if (this.lastTime === t) return;
    this.lastTime = t;
    this.nodes.uTime.value = t * 1.15;
    this.nodes.uDt.value = Math.max(0.0, Math.min(dt || 0.016, 0.1));
    for (let i = 0; i < this.nodes.passes.length; i++) {
      gpuCompute.dispatch(this.nodes.passes[i]);
    }
  },
};
