/* ───────────── 共用 WebGPU Compute Runner 與 StorageBuffer 底座（Phase 2A） ─────────────
   統一封裝 Three.js r188 StorageBufferAttribute + TSL compute() 派發與 WebGL2 安全降級檢查，
   供後續 20 萬級 GPU 爆破粒子、雲海流體尾流與分簇動態光照直接掛載使用。 */
import * as THREE from './three';
import { renderer } from './render';

export interface ComputeBufferSpec {
  attr: any;
  array: Float32Array;
  count: number;
  itemSize: number;
}

export const gpuCompute = {
  /** 目前後端是否原生支援 WebGPU Compute Shader */
  get supported(): boolean {
    const b = (renderer as any)?.backend;
    return !!b?.isWebGPUBackend && typeof (renderer as any).compute === 'function';
  },

  /** 建立可供 Compute Shader 與頂點著色器共享的 StorageBufferAttribute */
  createFloatBuffer(count: number, itemSize: number, init?: (arr: Float32Array) => void): ComputeBufferSpec {
    const array = new Float32Array(count * itemSize);
    if (init) init(array);
    const StorageAttr = (THREE as any).StorageBufferAttribute || THREE.BufferAttribute;
    const attr = new StorageAttr(array, itemSize);
    return { attr, array, count, itemSize };
  },

  /** 派發一個 Compute 節點，或一整批（陣列要固定同一個，引擎拿它當快取的鑰匙）（非 WebGPU 後端靜默略過，不拋錯） */
  dispatch(computeNode: any): boolean {
    if (!this.supported || !computeNode) return false;
    (renderer as any).compute(computeNode);
    return true;
  },

  /** 非同步派發 Compute 節點（供離線預烤或初始化階段使用） */
  async dispatchAsync(computeNode: any): Promise<boolean> {
    if (!this.supported || !computeNode) return false;
    if (typeof (renderer as any).computeAsync === 'function') {
      await (renderer as any).computeAsync(computeNode);
    } else {
      (renderer as any).compute(computeNode);
    }
    return true;
  },
};
