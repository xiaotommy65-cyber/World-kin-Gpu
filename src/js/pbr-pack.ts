/* ───────────── D2：Poly Haven CC0 1.0 實拍掃描 PBR 多生態微材質陣列載入器 ─────────────
   僅於 WebGPU AAA 模式背景非同步載入 5 組無縫 512×512 實拍材質（總計 0.67 MB，A=255 不透明）：
   Layer 0: cliff_side        (沉積岩崖)
   Layer 1: sand_01           (風蝕砂地)
   Layer 2: dark_rock_02      (火山玄武岩 / 撞擊坑焦岩)
   Layer 3: snow_field_aerial (極地冰原雪紋)
   Layer 4: aerial_grass_rock (溫帶植被苔原)
   打包為兩張 2D DataArrayTexture（tBioDiff RGB, tBioNorm RG=nor_gl XY / B=rough），
   確保 WebGPU 片元著色器總 Sampler 數 <= 13（嚴格低於 16 上限），且 WebGL2/?legacy=1 零下載。 */
import * as THREE from './three';
import { GFX } from './core';
import { aaa, aaaU } from './aaa';
import cliffDiff from '../assets/pbr/cliff_diff.webp';
import cliffNrm from '../assets/pbr/cliff_nrm.webp';
import sandDiff from '../assets/pbr/sand_diff.webp';
import sandNrm from '../assets/pbr/sand_nrm.webp';
import basaltDiff from '../assets/pbr/basalt_diff.webp';
import basaltNrm from '../assets/pbr/basalt_nrm.webp';
import iceDiff from '../assets/pbr/ice_diff.webp';
import iceNrm from '../assets/pbr/ice_nrm.webp';
import forestDiff from '../assets/pbr/forest_diff.webp';
import forestNrm from '../assets/pbr/forest_nrm.webp';

const SIZE = 512;
const LAYERS = 5;
const DIFF_URLS = [cliffDiff, sandDiff, basaltDiff, iceDiff, forestDiff];
const NRM_URLS = [cliffNrm, sandNrm, basaltNrm, iceNrm, forestNrm];

async function decodePixels(url: string, ctx: CanvasRenderingContext2D): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`PBR fetch ${res.status}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, {
    imageOrientation: 'none',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  ctx.drawImage(bmp, 0, 0, SIZE, SIZE);
  bmp.close();
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
}

function makeArrayTex(data: Uint8Array): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, SIZE, SIZE, LAYERS);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(GFX.aniso || 4, 8);
  t.needsUpdate = true;
  return t;
}

export const pbrPack = {
  started: false,
  ready: false,
  diffTex: null as THREE.DataArrayTexture | null,
  normTex: null as THREE.DataArrayTexture | null,

  load(): Promise<void> {
    if (this.started || !aaa.isWebGPU || !aaa.on) return Promise.resolve();
    this.started = true;
    return this.run().catch(err => {
      console.warn('PBR pack load skipped:', err);
      this.started = false;
    });
  },

  async run() {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const stride = SIZE * SIZE * 4;
    const diffBuf = new Uint8Array(stride * LAYERS);
    const normBuf = new Uint8Array(stride * LAYERS);

    for (let i = 0; i < LAYERS; i++) {
      const [dPx, nPx] = await Promise.all([decodePixels(DIFF_URLS[i], ctx), decodePixels(NRM_URLS[i], ctx)]);
      diffBuf.set(dPx, i * stride);
      normBuf.set(nPx, i * stride);
    }

    this.diffTex = makeArrayTex(diffBuf);
    this.normTex = makeArrayTex(normBuf);
    aaaU.tBioDiff.value = this.diffTex;
    aaaU.tBioNorm.value = this.normTex;
    aaaU.uBioPBR.value = 1;
    this.ready = true;
  },
};
