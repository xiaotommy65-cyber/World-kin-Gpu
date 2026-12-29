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
  sVis: any;
  nodes: GPUCullNodes;
  lastTown: any;
}

export const gpuCull = {
  town: null as any,
  count: 0,
  handle: null as GPUCityHandle | null,

  /** 該裝置是否啟用 GPU Compute 城市視錐與地平線剔除 */
  get active(): boolean {
    return aaa.isWebGPU && aaa.on && aaaCfg.gpuCull && gpuCompute.supported;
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

    const sA = gpuCompute.createFloatBuffer(count, 4);
    const sB = gpuCompute.createFloatBuffer(count, 4);
    const sC = gpuCompute.createFloatBuffer(count, 4);
    const sVis = gpuCompute.createFloatBuffer(count, 1);

    let o = 0;
    const pack = (arr: Float32Array) => {
      for (let i = 0; i < arr.length; i += S) {
        sA.array[o] = arr[i];
        sA.array[o + 1] = arr[i + 1];
        sA.array[o + 2] = arr[i + 2];
        sA.array[o + 3] = arr[i + 3];
        sB.array[o] = arr[i + 4];
        sB.array[o + 1] = arr[i + 5];
        sB.array[o + 2] = arr[i + 6];
        sB.array[o + 3] = arr[i + 7];
        sC.array[o] = arr[i + 8];
        sC.array[o + 1] = arr[i + 9];
        sC.array[o + 2] = arr[i + 10];
        sC.array[o + 3] = arr[i + 11];
        o += 4;
      }
    };
    pack(T.tall.data);
    pack(T.low.data);
    pack(T.cars);
    sVis.array.fill(1);

    const nodes = createCityCullCompute(sA.attr, sB.attr, sC.attr, sVis.attr, count);
    this.town = T;
    this.count = count;
    this.handle = { count, sA: sA.attr, sB: sB.attr, sC: sC.attr, sVis: sVis.attr, nodes, lastTown: T };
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
    gpuCompute.dispatch(n.computeNode);
  },

  clear() {
    this.town = null;
    this.count = 0;
    this.handle = null;
  },
};
