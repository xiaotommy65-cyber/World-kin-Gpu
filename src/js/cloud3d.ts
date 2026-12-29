/* ───────────── D3：3D 體積雲密場離線烘焙控制器（依裝置分級 64³ / 96³ / 128³） ───────────── */
import * as THREE from './three';
import { aaa, aaaCfg, aaaU } from './aaa';
import { gpuCompute } from './compute';
import { createCloud3DBakeCompute } from '../tsl/cosmos/cloud3d';

export const cloud3d = {
  ready: false,
  failed: false,
  size: 0,
  tex: null as any,

  init(): boolean {
    if (this.ready) return true;
    const size = aaaCfg.cloud3dSize;
    if (this.failed || !aaa.on || !gpuCompute.supported || size <= 0) return false;
    const Storage3D = (THREE as any).Storage3DTexture;
    if (!Storage3D) {
      this.failed = true;
      return false;
    }
    try {
      // 必須使用 HalfFloatType (rgba16float) 才支援 WebGPU 硬體三線性過濾
      const tex = new Storage3D(size, size, size);
      tex.type = THREE.HalfFloatType;
      tex.format = THREE.RGBAFormat;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.wrapR = THREE.RepeatWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;

      const bakeNode = createCloud3DBakeCompute(tex, size);
      gpuCompute.dispatch(bakeNode);

      this.tex = tex;
      this.size = size;
      aaaU.tCloud3D.value = tex;
      aaaU.uCloud3D.value = 1;
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('Cloud3D compute init skipped:', err);
      this.failed = true;
      aaaU.uCloud3D.value = 0;
      return false;
    }
  },
};
