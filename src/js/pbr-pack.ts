/* ───────────── D2/D4：Poly Haven CC0 1.0 實拍掃描 PBR 材質延遲載入器（依裝置分級） ─────────────
   - metal_nrm.webp (58 KB, metal_plate): mobile / desktop / ultra 皆載入（供星艦／機甲／座艙微拉絲與刮痕粗糙度）
   - 5 生態地形陣列 (0.67 MB, 512×512×5): 僅 desktop / ultra 載入（mobile 省頻寬跳過）
   - WebGL2 / ?legacy=1 / off: 零下載！
   所有 WebP 皆保持 A=255 不透明，避免 HTML5 Canvas Premultiplied Alpha 污染粗糙度。 */
import * as THREE from './three';
import { GFX } from './core';
import { aaa, aaaCfg, aaaU } from './aaa';
import metalNrmUrl from '../assets/pbr/metal_nrm.webp';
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

function makeMetalTex(data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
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
  metalReady: false,
  ready: false,
  metalTex: null as THREE.DataTexture | null,
  diffTex: null as THREE.DataArrayTexture | null,
  normTex: null as THREE.DataArrayTexture | null,

  load(): Promise<void> {
    if (this.started || !aaa.isWebGPU || !aaa.on || aaaCfg.pbrAssets === 'none') return Promise.resolve();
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

    // 1. 金屬微法線與粗糙度（mobile / desktop / ultra 皆載入，僅 58 KB）
    const mPx = await decodePixels(metalNrmUrl, ctx);
    this.metalTex = makeMetalTex(new Uint8Array(mPx));
    aaaU.tMetalNrm.value = this.metalTex;
    aaaU.uMetalPBR.value = 1;
    this.metalReady = true;

    // 2. 五大生態地形陣列（0.67 MB，僅 desktop / ultra 載入）
    if (aaaCfg.pbrAssets !== 'full') return;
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
