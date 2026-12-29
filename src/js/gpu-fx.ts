/* ───────────── WebGPU Compute 特效與空間模擬延遲載入入口（WebGL2 零下載） ───────────── */
import { oceanFFT } from './ocean-fft';
import { cloud3d } from './cloud3d';

export const gpuFx = {
  oceanFFT,
  cloud3d,

  /** 每幀驅動已啟用之 WebGPU Compute 管線（依 aaaCfg 分級自動節流／休眠） */
  update(time: number, dt: number, hasPlanet: boolean, isGas: boolean) {
    if (hasPlanet) {
      cloud3d.init();
      oceanFFT.update(time, dt, !isGas);
    }
  },

  /** ?prof=1 狀態摘要字串（全 ASCII，符合字型內嵌規範） */
  statusLine(): string {
    const fft = oceanFFT.ready ? 'on' : 'off';
    const c3d = cloud3d.ready ? String(cloud3d.size) : 'off';
    return `Compute | FFT:${fft} C3D:${c3d}`;
  },
};
