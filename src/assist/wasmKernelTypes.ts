/* ───────────── WASM + SIMD128 記憶體佈局常數與匯出型別契約（純 ES2024，零 DOM 依賴） ───────────── */

export interface WasmMemoryLike {
  readonly buffer: ArrayBuffer;
}

export interface WasmRuntimeLike {
  validate(bytes: Uint8Array): boolean;
  Module: new (bytes: Uint8Array) => object;
  Instance: new (mod: object) => { readonly exports: Record<string, unknown> };
}

export interface GlobalWithWasmAndPerf {
  readonly WebAssembly?: WasmRuntimeLike;
  readonly performance?: { now(): number };
}

export function highResNowMs(): number {
  const g = globalThis as unknown as GlobalWithWasmAndPerf;
  return g.performance ? g.performance.now() : Date.now();
}

export interface DspWasmExports {
  memory: WasmMemoryLike;
  goertzel_windowed: (ptr: number, winPtr: number, len: number, coeff: number, mean: number) => number;
  zncc_patch: (
    imgPtr: number,
    imgW: number,
    tplPtr: number,
    tplDenom: number,
    ox: number,
    oy: number,
    size: number,
  ) => number;
  dtw_band: (aPtr: number, bPtr: number, n: number, band: number, dpPtr: number) => number;
  goertzel_bank: (
    ptr: number,
    winPtr: number,
    scratchPtr: number,
    len: number,
    coeffPtr: number,
    outPtr: number,
    numFreqs: number,
    mean: number,
  ) => void;
  zncc_search_grid: (
    imgPtr: number,
    imgW: number,
    tplPtr: number,
    tplDenom: number,
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    step: number,
    size: number,
    outPtr: number,
  ) => number;
  biquad_notch_step: (statePtr: number, x: number) => number;
  kalman_step_1d: (
    statePtr: number,
    z: number,
    dt: number,
    accDecay: number,
    processNoiseAcc: number,
    measNoiseR: number,
    gateChi2: number,
  ) => number;
}

export interface SimdWasmExports {
  memory: WasmMemoryLike;
  simd_dot_f32: (aPtr: number, bPtr: number, len: number) => number;
  simd_zncc_patch: (
    imgPtr: number,
    imgW: number,
    tplPtr: number,
    tplDenom: number,
    ox: number,
    oy: number,
    size: number,
  ) => number;
  simd_zncc_search_grid: (
    imgPtr: number,
    imgW: number,
    tplPtr: number,
    tplDenom: number,
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    step: number,
    size: number,
    outPtr: number,
  ) => number;
  simd_soa_magnetism_scan: (
    xPtr: number,
    yPtr: number,
    vxPtr: number,
    vyPtr: number,
    rPtr: number,
    pPtr: number,
    count: number,
    aimX: number,
    aimY: number,
    leadSec: number,
    outPtr: number,
  ) => number;
}

// 2-page (128 KiB) non-overlapping aligned scalar linear memory layout
export const MEM_GOERTZEL_SAMPLES = 0;
export const MEM_GOERTZEL_WIN = 4096;
export const MEM_GOERTZEL_SCRATCH = 8192;
export const MEM_GOERTZEL_COEFFS = 12288;
export const MEM_GOERTZEL_OUT = 12800;
export const MEM_ZNCC_IMG = 16384;
export const MEM_ZNCC_TPL = 49152;
export const MEM_ZNCC_GRID_OUT = 53248;
export const MEM_DTW_A = 53280;
export const MEM_DTW_B = 57376;
export const MEM_DTW_DP = 61472;
export const MEM_BIQUAD_STATE = 70000;
export const MEM_KALMAN_STATE = 70144;

// SIMD 2-page (128 KiB) linear memory layout
export const SIMD_MEM_A = 0;
export const SIMD_MEM_B = 32768;
export const SIMD_MEM_ZNCC_IMG = 65536;
export const SIMD_MEM_ZNCC_TPL = 98304;
export const SIMD_MEM_ZNCC_GRID_OUT = 102400;
export const SIMD_MEM_SOA_X = 103424;
export const SIMD_MEM_SOA_Y = 105472;
export const SIMD_MEM_SOA_VX = 107520;
export const SIMD_MEM_SOA_VY = 109568;
export const SIMD_MEM_SOA_R = 111616;
export const SIMD_MEM_SOA_P = 113664;
export const SIMD_MEM_SOA_OUT = 115712;

export const SIMD_SOA_MAX_TARGETS = 512;

export interface SimdSoaScanResult {
  bestIdx: number;
  bestDistSq: number;
  bestTx: number;
  bestTy: number;
  bestRadius: number;
}

export interface WasmKernelStatus {
  active: boolean;
  simd128Active: boolean;
  binaryBytes: number;
  simdBinaryBytes: number;
  exportedKernels: readonly string[];
  compileMs: number;
}

export interface ZnccGridMatchResult {
  bestX: number;
  bestY: number;
  bestScore: number;
}
