/* ───────────── 零依賴原生 WebAssembly + 128-bit SIMD 二進位 DSP 微核心執行期（純 ES2024，零 DOM） ───────────── */

import { buildDspWasmBinary } from './wasmDspModule';
import { buildSimdVectorWasmBinary } from './wasmSimdSoaKernel';
import {
  highResNowMs,
  MEM_BIQUAD_STATE,
  MEM_DTW_A,
  MEM_DTW_B,
  MEM_DTW_DP,
  MEM_GOERTZEL_COEFFS,
  MEM_GOERTZEL_OUT,
  MEM_GOERTZEL_SAMPLES,
  MEM_GOERTZEL_SCRATCH,
  MEM_GOERTZEL_WIN,
  MEM_KALMAN_STATE,
  MEM_ZNCC_GRID_OUT,
  MEM_ZNCC_IMG,
  MEM_ZNCC_TPL,
  SIMD_MEM_A,
  SIMD_MEM_B,
  SIMD_MEM_SOA_OUT,
  SIMD_MEM_SOA_P,
  SIMD_MEM_SOA_R,
  SIMD_MEM_SOA_VX,
  SIMD_MEM_SOA_VY,
  SIMD_MEM_SOA_X,
  SIMD_MEM_SOA_Y,
  SIMD_MEM_ZNCC_GRID_OUT,
  SIMD_MEM_ZNCC_IMG,
  SIMD_MEM_ZNCC_TPL,
  SIMD_SOA_MAX_TARGETS,
  type DspWasmExports,
  type GlobalWithWasmAndPerf,
  type SimdSoaScanResult,
  type SimdWasmExports,
  type WasmKernelStatus,
  type ZnccGridMatchResult,
} from './wasmKernelTypes';

export { buildDspWasmBinary, buildSimdVectorWasmBinary, SIMD_SOA_MAX_TARGETS };
export type { SimdSoaScanResult, WasmKernelStatus, ZnccGridMatchResult };

/**
 * 原生 WebAssembly + 128-bit SIMD DSP 執行引擎：
 * 持有預編譯單例模組與固定線性記憶體視圖，所有熱路徑呼叫零堆積配置。
 */
export class WasmDspKernel {
  private readonly exports: DspWasmExports | null = null;
  private readonly u8: Uint8Array | null = null;
  private readonly i32: Int32Array | null = null;
  private readonly f32: Float32Array | null = null;
  private readonly f64: Float64Array | null = null;

  private readonly simdExports: SimdWasmExports | null = null;
  private readonly simdU8: Uint8Array | null = null;
  private readonly simdI32: Int32Array | null = null;
  private readonly simdF32: Float32Array | null = null;

  private readonly binaryBytes: number;
  private readonly simdBinaryBytes: number;
  private readonly compileMs: number;
  private cachedHannLen = -1;

  constructor() {
    const t0 = highResNowMs();
    const binary = buildDspWasmBinary();
    const simdBinary = buildSimdVectorWasmBinary();
    this.binaryBytes = binary.byteLength;
    this.simdBinaryBytes = simdBinary.byteLength;

    try {
      const wasm = (globalThis as unknown as GlobalWithWasmAndPerf).WebAssembly;
      if (wasm && wasm.validate(binary)) {
        const exp = new wasm.Instance(new wasm.Module(binary)).exports as unknown as DspWasmExports;
        this.exports = exp;
        const buf = exp.memory.buffer;
        this.u8 = new Uint8Array(buf);
        this.i32 = new Int32Array(buf);
        this.f32 = new Float32Array(buf);
        this.f64 = new Float64Array(buf);
      }
      if (wasm && wasm.validate(simdBinary)) {
        const sExp = new wasm.Instance(new wasm.Module(simdBinary)).exports as unknown as SimdWasmExports;
        this.simdExports = sExp;
        const sBuf = sExp.memory.buffer;
        this.simdU8 = new Uint8Array(sBuf);
        this.simdI32 = new Int32Array(sBuf);
        this.simdF32 = new Float32Array(sBuf);
      }
    } catch {
      this.exports = null;
      this.simdExports = null;
    }

    this.compileMs = Math.max(0, highResNowMs() - t0);
  }

  isActive(): boolean {
    return this.exports !== null;
  }

  isSimd128Active(): boolean {
    return this.simdExports !== null;
  }

  getStatus(): WasmKernelStatus {
    const kernels: string[] = this.exports
      ? [
          'goertzel_windowed',
          'goertzel_bank',
          'zncc_patch',
          'zncc_search_grid',
          'dtw_band',
          'biquad_notch_step',
          'kalman_step_1d',
        ]
      : [];
    if (this.simdExports) {
      kernels.push(
        'simd_dot_f32 (v128)',
        'simd_zncc_patch (v128)',
        'simd_zncc_search_grid (v128)',
        'simd_soa_magnetism_scan (v128)',
      );
    }
    return {
      active: this.exports !== null,
      simd128Active: this.simdExports !== null,
      binaryBytes: this.binaryBytes + (this.simdExports ? this.simdBinaryBytes : 0),
      simdBinaryBytes: this.simdBinaryBytes,
      exportedKernels: kernels,
      compileMs: this.compileMs,
    };
  }

  private ensureHannWindow(n: number): void {
    if (!this.f64 || this.cachedHannLen === n) return;
    const base = MEM_GOERTZEL_WIN >>> 3;
    const invNMinus1 = 1 / Math.max(1, n - 1);
    for (let i = 0; i < n; i += 1) {
      this.f64[base + i] = 0.5 * (1 - Math.cos(2 * Math.PI * i * invNMinus1));
    }
    this.cachedHannLen = n;
  }

  goertzelAmplitude(
    samples: ArrayLike<number>,
    sampleRateHz: number,
    targetFreqHz: number,
    sampleCount?: number,
  ): number {
    const n = sampleCount === undefined ? samples.length : Math.min(sampleCount, samples.length);
    if (n < 6 || n > 512 || sampleRateHz <= 0 || targetFreqHz <= 0 || targetFreqHz >= sampleRateHz * 0.48) {
      return 0;
    }

    let mean = 0;
    for (let i = 0; i < n; i += 1) mean += samples[i] ?? 0;
    mean /= n;

    const coeff = 2 * Math.cos((2 * Math.PI * targetFreqHz) / sampleRateHz);
    if (this.exports && this.f64) {
      this.ensureHannWindow(n);
      const sBase = MEM_GOERTZEL_SAMPLES >>> 3;
      for (let i = 0; i < n; i += 1) this.f64[sBase + i] = samples[i] ?? mean;
      const power = this.exports.goertzel_windowed(MEM_GOERTZEL_SAMPLES, MEM_GOERTZEL_WIN, n, coeff, mean);
      return Number.isFinite(power) && power > 0 ? (4 * Math.sqrt(power)) / n : 0;
    }

    let s1 = 0;
    let s2 = 0;
    const invNMinus1 = 1 / Math.max(1, n - 1);
    for (let i = 0; i < n; i += 1) {
      const w = 0.5 * (1 - Math.cos(2 * Math.PI * i * invNMinus1));
      const s = ((samples[i] ?? mean) - mean) * w + coeff * s1 - s2;
      s2 = s1;
      s1 = s;
    }
    const power = s2 * s2 + s1 * s1 - coeff * s1 * s2;
    return power > 0 ? (4 * Math.sqrt(power)) / n : 0;
  }

  goertzelAmplitudeBank(
    samples: ArrayLike<number>,
    sampleRateHz: number,
    freqsHz: ArrayLike<number>,
    outAmps: Float64Array,
    sampleCount?: number,
  ): void {
    const n = sampleCount === undefined ? samples.length : Math.min(sampleCount, samples.length);
    const kCount = Math.min(freqsHz.length, outAmps.length, 64);
    if (n < 6 || n > 512 || sampleRateHz <= 0 || kCount <= 0) {
      for (let k = 0; k < kCount; k += 1) outAmps[k] = 0;
      return;
    }

    let mean = 0;
    for (let i = 0; i < n; i += 1) mean += samples[i] ?? 0;
    mean /= n;

    if (this.exports && this.f64) {
      this.ensureHannWindow(n);
      const sBase = MEM_GOERTZEL_SAMPLES >>> 3;
      for (let i = 0; i < n; i += 1) this.f64[sBase + i] = samples[i] ?? mean;
      const cBase = MEM_GOERTZEL_COEFFS >>> 3;
      const twoPiOverFs = (2 * Math.PI) / sampleRateHz;
      for (let k = 0; k < kCount; k += 1) {
        const f = freqsHz[k] ?? 0;
        this.f64[cBase + k] = f > 0 && f < sampleRateHz * 0.48 ? 2 * Math.cos(twoPiOverFs * f) : 0;
      }
      this.exports.goertzel_bank(
        MEM_GOERTZEL_SAMPLES, MEM_GOERTZEL_WIN, MEM_GOERTZEL_SCRATCH,
        n, MEM_GOERTZEL_COEFFS, MEM_GOERTZEL_OUT, kCount, mean,
      );
      const oBase = MEM_GOERTZEL_OUT >>> 3;
      const scale = 4 / n;
      for (let k = 0; k < kCount; k += 1) {
        const f = freqsHz[k] ?? 0;
        const p = this.f64[oBase + k] ?? 0;
        outAmps[k] = f > 0 && f < sampleRateHz * 0.48 && p > 0 ? scale * Math.sqrt(p) : 0;
      }
      return;
    }

    for (let k = 0; k < kCount; k += 1) {
      outAmps[k] = this.goertzelAmplitude(samples, sampleRateHz, freqsHz[k] ?? 0, n);
    }
  }

  uploadLumaImage(img: Uint8Array): boolean {
    if (img.byteLength > 32768) return false;
    let ok = false;
    if (this.u8) {
      this.u8.set(img, MEM_ZNCC_IMG);
      ok = true;
    }
    if (this.simdU8) {
      this.simdU8.set(img, SIMD_MEM_ZNCC_IMG);
      ok = true;
    }
    return ok;
  }

  uploadCenteredTemplate(centeredTpl: Float32Array): boolean {
    if (centeredTpl.length > 1024) return false;
    let ok = false;
    if (this.f32) {
      this.f32.set(centeredTpl, MEM_ZNCC_TPL >>> 2);
      ok = true;
    }
    if (this.simdF32) {
      this.simdF32.set(centeredTpl, SIMD_MEM_ZNCC_TPL >>> 2);
      ok = true;
    }
    return ok;
  }

  znccAtUploaded(imgW: number, tplDenom: number, ox: number, oy: number, size: number): number {
    if (!this.exports) return 0;
    const score = this.exports.zncc_patch(MEM_ZNCC_IMG, imgW, MEM_ZNCC_TPL, tplDenom, ox, oy, size);
    return Number.isFinite(score) ? score : 0;
  }

  simdZnccAtUploaded(imgW: number, tplDenom: number, ox: number, oy: number, size: number): number {
    if (this.simdExports) {
      const score = this.simdExports.simd_zncc_patch(
        SIMD_MEM_ZNCC_IMG, imgW, SIMD_MEM_ZNCC_TPL, tplDenom, ox, oy, size,
      );
      return Number.isFinite(score) ? score : 0;
    }
    return this.znccAtUploaded(imgW, tplDenom, ox, oy, size);
  }

  znccSearchGridUploaded(
    imgW: number, tplDenom: number,
    startX: number, startY: number, endX: number, endY: number,
    step: number, size: number, out?: ZnccGridMatchResult,
  ): ZnccGridMatchResult {
    const res = out ?? { bestX: startX, bestY: startY, bestScore: -2 };
    if (!this.exports || !this.i32 || !this.f32) {
      res.bestX = startX;
      res.bestY = startY;
      res.bestScore = -2;
      return res;
    }
    const score = this.exports.zncc_search_grid(
      MEM_ZNCC_IMG, imgW, MEM_ZNCC_TPL, tplDenom,
      startX | 0, startY | 0, endX | 0, endY | 0,
      Math.max(1, step | 0), size | 0, MEM_ZNCC_GRID_OUT,
    );
    const baseI32 = MEM_ZNCC_GRID_OUT >>> 2;
    res.bestX = this.i32[baseI32] ?? startX;
    res.bestY = this.i32[baseI32 + 1] ?? startY;
    res.bestScore = Number.isFinite(score) ? score : -2;
    return res;
  }

  simdZnccSearchGridUploaded(
    imgW: number, tplDenom: number,
    startX: number, startY: number, endX: number, endY: number,
    step: number, size: number, out?: ZnccGridMatchResult,
  ): ZnccGridMatchResult {
    if (this.simdExports && this.simdI32) {
      const res = out ?? { bestX: startX, bestY: startY, bestScore: -2 };
      const score = this.simdExports.simd_zncc_search_grid(
        SIMD_MEM_ZNCC_IMG, imgW, SIMD_MEM_ZNCC_TPL, tplDenom,
        startX | 0, startY | 0, endX | 0, endY | 0,
        Math.max(1, step | 0), size | 0, SIMD_MEM_ZNCC_GRID_OUT,
      );
      const baseI32 = SIMD_MEM_ZNCC_GRID_OUT >>> 2;
      res.bestX = this.simdI32[baseI32] ?? startX;
      res.bestY = this.simdI32[baseI32 + 1] ?? startY;
      res.bestScore = Number.isFinite(score) ? score : -2;
      return res;
    }
    return this.znccSearchGridUploaded(imgW, tplDenom, startX, startY, endX, endY, step, size, out);
  }

  znccPatch(
    img: Uint8Array, imgW: number, centeredTpl: Float32Array,
    tplDenom: number, ox: number, oy: number, size: number,
  ): number {
    if ((this.simdExports || this.exports) && this.uploadLumaImage(img) && this.uploadCenteredTemplate(centeredTpl)) {
      return this.simdZnccAtUploaded(imgW, tplDenom, ox, oy, size);
    }
    if (size <= 0) return 0;
    let sum = 0;
    for (let y = 0; y < size; y += 1) {
      const row = (oy + y) * imgW + ox;
      for (let x = 0; x < size; x += 1) sum += img[row + x] ?? 0;
    }
    const mean = sum / (size * size);
    let dot = 0;
    let varP = 0;
    let idx = 0;
    for (let y = 0; y < size; y += 1) {
      const row = (oy + y) * imgW + ox;
      for (let x = 0; x < size; x += 1) {
        const d = (img[row + x] ?? 0) - mean;
        dot += d * (centeredTpl[idx] ?? 0);
        varP += d * d;
        idx += 1;
      }
    }
    const denom = Math.sqrt(varP * tplDenom);
    return denom <= 1e-5 ? 0 : dot / denom;
  }

  uploadSimdVectors(a: Float32Array, b: Float32Array): boolean {
    if (!this.simdF32 || a.length > 8192 || b.length > 8192) return false;
    this.simdF32.set(a, SIMD_MEM_A >>> 2);
    this.simdF32.set(b, SIMD_MEM_B >>> 2);
    return true;
  }

  simdDotUploaded(len: number): number {
    if (!this.simdExports) return 0;
    const v = this.simdExports.simd_dot_f32(SIMD_MEM_A, SIMD_MEM_B, Math.min(8192, len | 0));
    return Number.isFinite(v) ? v : 0;
  }

  simdDotF32(a: Float32Array, b: Float32Array): number {
    const n = Math.min(a.length, b.length);
    if (n <= 0) return 0;
    if (this.simdExports && n <= 8192 && this.uploadSimdVectors(a, b)) {
      return this.simdDotUploaded(n);
    }
    let sum = 0;
    for (let i = 0; i < n; i += 1) sum += (a[i] ?? 0) * (b[i] ?? 0);
    return sum;
  }

  dtwBandedDistance(
    a: ReadonlyArray<{ x: number; y: number }>,
    b: ReadonlyArray<{ x: number; y: number }>,
    band: number,
  ): number {
    const n = Math.min(a.length, b.length);
    if (n <= 0) return 1e9;
    if (this.exports && this.f32 && n <= 512) {
      const baseA = MEM_DTW_A >>> 2;
      const baseB = MEM_DTW_B >>> 2;
      for (let i = 0; i < n; i += 1) {
        const pa = a[i];
        const pb = b[i];
        this.f32[baseA + i * 2] = pa ? pa.x : 0;
        this.f32[baseA + i * 2 + 1] = pa ? pa.y : 0;
        this.f32[baseB + i * 2] = pb ? pb.x : 0;
        this.f32[baseB + i * 2 + 1] = pb ? pb.y : 0;
      }
      const dist = this.exports.dtw_band(MEM_DTW_A, MEM_DTW_B, n, Math.max(1, band | 0), MEM_DTW_DP);
      return Number.isFinite(dist) ? dist : 1e9;
    }

    let prev = new Float32Array(n + 1).fill(1e9);
    let curr = new Float32Array(n + 1).fill(1e9);
    prev[0] = 0;
    const safeBand = Math.max(1, band | 0);
    for (let i = 1; i <= n; i += 1) {
      curr.fill(1e9);
      const jStart = Math.max(1, i - safeBand);
      const jEnd = Math.min(n, i + safeBand);
      const pa = a[i - 1];
      const ax = pa ? pa.x : 0;
      const ay = pa ? pa.y : 0;
      for (let j = jStart; j <= jEnd; j += 1) {
        const pb = b[j - 1];
        const dist = Math.hypot(ax - (pb ? pb.x : 0), ay - (pb ? pb.y : 0));
        curr[j] = dist + Math.min(prev[j] ?? 1e9, curr[j - 1] ?? 1e9, prev[j - 1] ?? 1e9);
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return (prev[n] ?? 1e9) / n;
  }

  biquadNotchStep(stateBuf: Float64Array, x: number): number {
    if (this.exports && this.f64) {
      const base = MEM_BIQUAD_STATE >>> 3;
      this.f64.set(stateBuf.subarray(0, 7), base);
      const y = this.exports.biquad_notch_step(MEM_BIQUAD_STATE, x);
      stateBuf[5] = this.f64[base + 5]!;
      stateBuf[6] = this.f64[base + 6]!;
      return Number.isFinite(y) ? y : x;
    }
    const y = stateBuf[0]! * x + stateBuf[5]!;
    stateBuf[5] = stateBuf[1]! * x - stateBuf[3]! * y + stateBuf[6]!;
    stateBuf[6] = stateBuf[2]! * x - stateBuf[4]! * y;
    return y;
  }

  kalmanStep1D(
    stateBuf: Float64Array,
    z: number, dt: number, accDecay: number,
    processNoiseAcc: number, measNoiseR: number, gateChi2: number,
  ): boolean {
    if (this.exports && this.f64) {
      const base = MEM_KALMAN_STATE >>> 3;
      for (let i = 0; i < 9; i += 1) this.f64[base + i] = stateBuf[i]!;
      const gated = this.exports.kalman_step_1d(
        MEM_KALMAN_STATE, z, dt, accDecay, processNoiseAcc, measNoiseR, gateChi2,
      );
      for (let i = 0; i < 10; i += 1) stateBuf[i] = this.f64[base + i]!;
      return gated !== 0;
    }
    return false;
  }

  uploadSoaTargets(
    x: Float32Array, y: Float32Array, vx: Float32Array, vy: Float32Array,
    radius: Float32Array, priority: Float32Array, count: number,
  ): boolean {
    if (!this.simdF32 || count <= 0 || count > SIMD_SOA_MAX_TARGETS) return false;
    this.simdF32.set(x.subarray(0, count), SIMD_MEM_SOA_X >>> 2);
    this.simdF32.set(y.subarray(0, count), SIMD_MEM_SOA_Y >>> 2);
    this.simdF32.set(vx.subarray(0, count), SIMD_MEM_SOA_VX >>> 2);
    this.simdF32.set(vy.subarray(0, count), SIMD_MEM_SOA_VY >>> 2);
    this.simdF32.set(radius.subarray(0, count), SIMD_MEM_SOA_R >>> 2);
    this.simdF32.set(priority.subarray(0, count), SIMD_MEM_SOA_P >>> 2);
    return true;
  }

  simdSoaMagnetismScanUploaded(
    count: number, aimX: number, aimY: number, leadSec: number, out?: SimdSoaScanResult,
  ): SimdSoaScanResult | null {
    if (!this.simdExports || !this.simdI32 || !this.simdF32 || count <= 0 || count > SIMD_SOA_MAX_TARGETS) {
      return null;
    }
    const bestIdx = this.simdExports.simd_soa_magnetism_scan(
      SIMD_MEM_SOA_X, SIMD_MEM_SOA_Y, SIMD_MEM_SOA_VX, SIMD_MEM_SOA_VY,
      SIMD_MEM_SOA_R, SIMD_MEM_SOA_P, count | 0, aimX, aimY, leadSec, SIMD_MEM_SOA_OUT,
    );
    const res = out ?? { bestIdx: -1, bestDistSq: Infinity, bestTx: aimX, bestTy: aimY, bestRadius: 0 };
    const base = SIMD_MEM_SOA_OUT >>> 2;
    res.bestIdx = bestIdx;
    res.bestDistSq = bestIdx >= 0 ? this.simdF32[base + 1]! : Infinity;
    res.bestTx = bestIdx >= 0 ? this.simdF32[base + 2]! : aimX;
    res.bestTy = bestIdx >= 0 ? this.simdF32[base + 3]! : aimY;
    res.bestRadius = bestIdx >= 0 ? this.simdF32[base + 4]! : 0;
    return res;
  }
}

let sharedKernelInstance: WasmDspKernel | null = null;

/** 取得共用的預編譯 WASM + SIMD DSP 單例 */
export function getSharedWasmDspKernel(): WasmDspKernel {
  if (!sharedKernelInstance) {
    sharedKernelInstance = new WasmDspKernel();
  }
  return sharedKernelInstance;
}
