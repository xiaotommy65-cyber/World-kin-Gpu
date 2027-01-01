/* ───────────── WebGPU Compute 特效與空間模擬延遲載入入口（WebGL2 零下載） ───────────── */
import { renderer } from './render';
import { oceanFFT } from './ocean-fft';
import { cloud3d } from './cloud3d';
import { gpuEmbers } from './gpu-embers';
import { lavaCompute } from './lava-compute';
import { gpuCull } from './gpu-cull';

export const gpuFx = {
  oceanFFT,
  cloud3d,
  gpuEmbers,
  lavaCompute,
  gpuCull,

  /** 每幀驅動已啟用之 WebGPU Compute 管線（依 aaaCfg 分級自動節流／休眠） */
  update(time: number, dt: number, hasPlanet: boolean, wet: boolean, solid: boolean) {
    if (hasPlanet) {
      cloud3d.init();
      oceanFFT.update(time, dt, wet);
      lavaCompute.update(dt);
    }
    gpuEmbers.update(dt, solid);
  },

  /** 先把運算的著色器在背景編好：不先編，第一次開火那一格要停下來等 */
  async warm() {
    gpuEmbers.init();
    lavaCompute.init();
    const L = [
      gpuEmbers.nodes?.computeNode,
      lavaCompute.nodes?.passAtoB,
      lavaCompute.nodes?.passBtoA,
      ...(gpuCull.handle?.nodes.passes || []),
    ].filter(Boolean);
    if (L.length)
      await (renderer as any).compileComputeAsync(L).catch((e: any) => console.warn('運算著色器編譯失敗', e));
  },

  /** ?prof=1 狀態摘要字串（全 ASCII，符合字型內嵌規範） */
  statusLine(): string {
    const fft = oceanFFT.ready ? 'on' : 'off';
    const c3d = cloud3d.ready ? String(cloud3d.size) : 'off';
    const emb = gpuEmbers.ready ? `${Math.round(gpuEmbers.max / 1000)}k` : 'off';
    const lav = lavaCompute.ready ? String(lavaCompute.width) : 'off';
    const cul = gpuCull.active && gpuCull.handle ? `${Math.round(gpuCull.count / 1000)}k` : 'off';
    return `Compute | FFT:${fft} C3D:${c3d} Emb:${emb} Lav:${lav} Cull:${cul}`;
  },
};
