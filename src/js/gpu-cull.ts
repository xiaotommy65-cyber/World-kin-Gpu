/* ───────────── D7：GPU Compute 城市剔除控制器（僅 desktop / ultra 啟用，WebGL2 零影響） ───────────── */
import * as Sim from '../sim/index';
import * as THREE from './three';
import { aaa, aaaCfg } from './aaa';
import { gpuCompute } from './compute';
import { createCityCullCompute, type GPUCullNodes } from '../tsl/cosmos/gpu-cull';

const S = Sim.STRIDE;
const _frustum = new THREE.Frustum();
const _mat = new THREE.Matrix4();

export interface GPUCityHandle {
  count: number;
  sA: any;
  sB: any;
  sC: any;
  /** 看得見的那些，在上面三份裡的編號 */
  sIdx: any;
  /** 間接繪圖的指令：要畫幾份由顯示卡自己填 */
  draw: any;
  cap: number;
  nodes: GPUCullNodes;
}

/** 最大的城約五萬件，留到六萬四千 */
const ROOM = 65536;

function make(cap: number): GPUCityHandle {
  const [sA, sB, sC] = [0, 0, 0].map(() => gpuCompute.createFloatBuffer(cap, 4).attr),
    sIdx = new (THREE as any).StorageBufferAttribute(new Uint32Array(cap), 1),
    draw = new (THREE as any).IndirectStorageBufferAttribute(new Uint32Array(5), 1);
  return { count: 0, cap, sA, sB, sC, sIdx, draw, nodes: createCityCullCompute(sA, sB, sC, sIdx, draw, cap) };
}

export const gpuCull = {
  town: null as any,
  count: 0,
  handle: null as GPUCityHandle | null,

  /** 該裝置是否啟用 GPU Compute 城市視錐與地平線剔除 */
  get active(): boolean {
    return aaa.isWebGPU && aaa.on && aaaCfg.gpuCull && gpuCompute.supported;
  },

  /** 至少要放得下幾棟的緩衝。一開始就留很寬，換星球才不必重建 */
  reserve(n: number): GPUCityHandle {
    return this.handle && this.handle.cap >= n
      ? this.handle
      : (this.handle = make(Math.max(ROOM, Math.ceil(n * 1.25))));
  },

  /** 建立整座城市的 GPU StorageBuffer（換星球時僅上傳一次） */
  build(T: Sim.Town): GPUCityHandle | null {
    if (!this.active) return null;
    if (this.town === T && this.handle) return this.handle;

    const tallN = T.tall.data.length / S;
    const lowN = T.low.data.length / S;
    const carsN = T.cars.length / S;
    const count = tallN + lowN + carsN;
    if (count <= 0) return null;

    // 位子夠就沿用同一批緩衝、同一支著色器，只換內容：重建會讓換星球那一刻多編一次著色器
    const h = this.reserve(count);
    const A = h.sA.array as Float32Array,
      B = h.sB.array as Float32Array,
      C = h.sC.array as Float32Array;

    let o = 0;
    const pack = (arr: Float32Array) => {
      for (let i = 0; i < arr.length; i += S) {
        A[o] = arr[i];
        A[o + 1] = arr[i + 1];
        A[o + 2] = arr[i + 2];
        A[o + 3] = arr[i + 3];
        B[o] = arr[i + 4];
        B[o + 1] = arr[i + 5];
        B[o + 2] = arr[i + 6];
        B[o + 3] = arr[i + 7];
        C[o] = arr[i + 8];
        C[o + 1] = arr[i + 9];
        C[o + 2] = arr[i + 10];
        C[o + 3] = arr[i + 11];
        o += 4;
      }
    };
    pack(T.tall.data);
    pack(T.low.data);
    pack(T.cars);
    for (const b of [h.sA, h.sB, h.sC]) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, o);
      b.needsUpdate = true;
    }
    for (const n of h.nodes.passes.slice(1)) n.count = count;

    this.town = T;
    this.count = h.count = count;
    this.handle = h;
    return this.handle;
  },

  /** 每幀派發 GPU 視錐／地平線剔除 */
  dispatch(
    cam: any,
    bodyMatrixWorld: any,
    eyeUnit: THREE.Vector3,
    horizonCos: number,
    lowHorizonCos: number,
    showLow: boolean,
    showCars: boolean,
    time: number,
  ) {
    const h = this.handle;
    if (!h) return;
    _mat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(bodyMatrixWorld);
    _frustum.setFromProjectionMatrix(_mat);
    const n = h.nodes;
    for (let i = 0; i < 6; i++) {
      const pl = _frustum.planes[i];
      n.uPlanes[i].set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    }
    n.uEye.value.copy(eyeUnit);
    n.uHorizonCos.value = horizonCos;
    n.uLowHorizonCos.value = lowHorizonCos;
    n.uShowLow.value = showLow ? 1.0 : 0.0;
    n.uShowCars.value = showCars ? 1.0 : 0.0;
    n.uTime.value = time;
    gpuCompute.dispatch(n.passes);
  },

  clear() {
    this.town = null;
    this.count = 0;
  },
};
