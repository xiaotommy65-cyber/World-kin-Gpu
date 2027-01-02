/* ───────────── AAA 次世代 WebGPU 渲染管線開關、智慧裝置分級與共用 Uniforms（Phase 2 / 2A） ─────────────
   - 桌機 WebGPU（high / ultra）：全開頂級光影與立體空間場（IBL + GTAO + 體積星雲 + 極光 + 丁達爾光柱 + 變形耀斑）
   - 手機 WebGPU（mid）：智慧啟用高 CP 值視覺組（IBL + 輕量 6 步體積場 + 極光 + 相對論扭曲 + 變形光暈 + 電影調色，省去最吃頻寬的半解析 GTAO / GodRays）
   - 省電檔（low）或 WebGL2 降級後端：預設維持 1:1 原版零回歸
   - 手機預設是原版畫面（PLAIN），要在設定打開「新光影」才有上面那一組
   - 網址參數 ?aaa=1 / ?legacy=1 可強制覆蓋；?compare=1 或 \ 鍵即時分割對比 */
import * as THREE from './three';
import { GFX, Q, QUALITY, TOUCH, V3 } from './core';

export type AAATier = 'off' | 'mobile' | 'desktop' | 'ultra';

export interface AAAConfig {
  tier: AAATier;
  ibl: boolean;
  gtao: boolean;
  godrays: boolean;
  anamorphic: boolean;
  volumetric: boolean;
  volSteps: number;
  aurora: boolean;
  /** D3 3D Volumetric Cloud Storage3DTexture resolution (0 / 64 / 96 / 128) */
  cloud3dSize: number;
  /** D5 GPU Compute fire-rain particle cap */
  emberMax: number;
  /** D6 GPU Compute thermal lava diffusion texture width (0 / 256 / 512) */
  lavaRes: number;
  /** D2/D4 CC0 PBR asset budget: none / metal / full */
  pbrAssets: 'none' | 'metal' | 'full';
  /** D7 GPU Compute city frustum/horizon culling */
  gpuCull: boolean;
  /** Phase 2E #1: 32^3 Filmic 3D LUT（?look=film 才用） */
  lut3d: boolean;
  /** Phase 2E #2: Extended dynamic combat point lights (0 / 12 / 24) */
  xLights: number;
}

const TIER_PRESETS: Record<AAATier, AAAConfig> = {
  off: {
    tier: 'off',
    ibl: false,
    gtao: false,
    godrays: false,
    anamorphic: false,
    volumetric: false,
    volSteps: 0,
    aurora: false,
    cloud3dSize: 0,
    emberMax: 0,
    lavaRes: 0,
    pbrAssets: 'none',
    gpuCull: false,
    lut3d: false,
    xLights: 0,
  },
  mobile: {
    tier: 'mobile',
    ibl: true,
    gtao: false,
    godrays: false,
    anamorphic: true,
    volumetric: true,
    volSteps: 5,
    aurora: true,
    cloud3dSize: 64,
    emberMax: 16384,
    lavaRes: 256,
    pbrAssets: 'metal',
    gpuCull: false, // 都市低空在雲端試開過，沒有比較快；真手機量過再決定
    lut3d: true,
    xLights: 12,
  },
  desktop: {
    tier: 'desktop',
    ibl: true,
    gtao: true,
    godrays: true,
    anamorphic: true,
    volumetric: true,
    volSteps: 8,
    aurora: true,
    cloud3dSize: 96,
    emberMax: 98304,
    lavaRes: 512,
    pbrAssets: 'full',
    gpuCull: true,
    lut3d: true,
    xLights: 24,
  },
  ultra: {
    tier: 'ultra',
    ibl: true,
    gtao: true,
    godrays: true,
    anamorphic: true,
    volumetric: true,
    volSteps: 10,
    aurora: true,
    cloud3dSize: 128,
    emberMax: 196608,
    lavaRes: 512,
    pbrAssets: 'full',
    gpuCull: true,
    lut3d: true,
    xLights: 24,
  },
};

export const aaaCfg: AAAConfig = { ...TIER_PRESETS.off };

export const aaaU = {
  /** 1 = 啟用 AAA 次世代光影；0 = 1:1 原版（可於執行期即時切換，供前後對比與分割拉桿使用） */
  uAAA: { value: 0 },
  /** 1 = 另一套調色（冷暗暖亮、深藍天空、暗機身、電影調色表），預設沿用原版的 AgX；網址加 ?look=film 打開 */
  uLook: { value: 0 },
  /** 256×128 HalfFloat 等距圓柱動態太空 HDRI/IBL 貼圖（含多階 Mipmap） */
  tIBL: { value: null as THREE.Texture | null },
  /** 1 = 動態 IBL 探針已就緒 */
  uIBL: { value: 0 },
  /** 即時分割對比位置（0 = 關閉分割；0.01~0.99 = 左側原版 / 右側 AAA） */
  uSplit: { value: 0 },
  /** 跨模組共用行星與宇宙即時環境參數（由 spaceIBL.update() 每幀同步，零循環依賴） */
  uAtmCol: { value: new V3(0.32, 0.58, 1.0) },
  uSunCol: { value: new V3(1.0, 0.96, 0.9) },
  uCityCol: { value: new V3(1.0, 0.74, 0.42) },
  /** (uAir, uCrit, uHot, hasCity) */
  uPlanetP: { value: new THREE.Vector4(1, 0, 0, 0) },
  /** 1 = 鏡頭聚焦於行星附近；0 = 深空恆星／黑洞視角 */
  uHasPlanet: { value: 1 },
  /** 連續場景時間（秒） */
  uTime: { value: 0 },
  /** D1 WebGPU Compute 2D FFT 物理海洋貼圖（128×128 RGBA16Float: h, slopeX, slopeZ, Jacobian foam） */
  tOcean: { value: null as THREE.Texture | null },
  uOceanFFT: { value: 0 },
  /** D2 Poly Haven CC0 1.0 實拍掃描 PBR 多生態微材質陣列（512×512×5：岩崖/沙丘/玄武岩/冰原/植被） */
  tBioDiff: { value: null as THREE.Texture | null },
  tBioNorm: { value: null as THREE.Texture | null },
  uBioPBR: { value: 0 },
  /** D3 WebGPU Compute 3D 體積雲密場（64³/96³/128³ RGBA16Float Storage3DTexture） */
  tCloud3D: { value: null as THREE.Texture | null },
  uCloud3D: { value: 0 },
  /** D4 Poly Haven CC0 實拍金屬微法線與粗糙度貼圖（512×512 RG=nor_gl XY / B=rough） */
  tMetalNrm: { value: null as THREE.Texture | null },
  uMetalPBR: { value: 0 },
  /** D6 WebGPU Compute 零延遲熔岩熱擴散與彈坑餘輝覆蓋層（RGBA16Float StorageTexture） */
  tLava: { value: null as THREE.Texture | null },
  uLavaGPU: { value: 0 },
  /** Phase 2E #1: 32³ 電影 3D LUT */
  tLut3D: { value: null as THREE.Texture | null },
  uLutOn: { value: 0 },
  /** Phase 2E #2: 24 盞擴充動態戰場點光（(x,y,z,falloff) + (r,g,b)） */
  uXLA: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 1)) },
  uXLB: { value: Array.from({ length: 24 }, () => new V3()) },
  uXLCount: { value: 0 },
};

/** 手機：手機大小的畫面上看不出來的那幾段，編譯著色器前就拿掉（不是跑到才跳過）。?slim=0 留著全部，比較用 */
export const SLIM = TOUCH && Q.get('slim') !== '0';
/** 手機：鏡頭離星球中心超過幾個半徑，海浪就平到看不出來，不算也不取樣 */
export const SEA_FAR = 2.4;
const forceLegacy = Q.get('legacy') === '1';
const forceAAA = Q.get('aaa') === '1';
/** 手機上玩家自己打開了「新光影」（設定的畫面頁）。沒打開就是原版畫面：真手機量過，新光影全開要多一倍的時間 */
export const wantFx = (() => {
  try {
    return localStorage.getItem('worldkiln.fx') === '1';
  } catch {
    return false;
  }
})();
/** 這次開遊戲從頭到尾都不用新光影：著色器編譯前就把那幾段拿掉。只在執行時跳過的話，手機顯示卡還是要為它們留位子 */
export const PLAIN = forceLegacy || (TOUCH && !forceAAA && !wantFx);
if (PLAIN)
  for (const k of [
    'uAAA',
    'uLook',
    'uIBL',
    'uOceanFFT',
    'uBioPBR',
    'uCloud3D',
    'uMetalPBR',
    'uLavaGPU',
    'uLutOn',
    'uXLCount',
  ] as const)
    (aaaU[k] as { value: number; fixed?: number }).fixed = 0;
const initCompare = Q.get('compare') === '1';
/** 逐項開關，比較速度用：?fx=-gtao,-godrays 代表關掉這兩道，不加減號是打開 */
const pick = (Q.get('fx') || '').split(',').filter(Boolean);
const SWITCH = ['gtao', 'godrays', 'anamorphic', 'volumetric'] as const;

function applyTier(t: AAATier) {
  Object.assign(aaaCfg, TIER_PRESETS[t]);
  if (t !== 'off')
    for (const k of SWITCH) {
      if (pick.includes(k)) aaaCfg[k] = true;
      if (pick.includes('-' + k)) aaaCfg[k] = false;
    }
  // 立體雲紋理會把低空整片的雲海削成幾塊薄霧，使用者選了雲海（01-02）。想比較就加 ?fx=cloud3d
  if (!pick.includes('cloud3d')) aaaCfg.cloud3dSize = 0;
  // 太空薄霧在手機上只剩背景灰一點點，卻要為它把整張深度留下來
  if (SLIM && t === 'mobile') Object.assign(aaaCfg, { xLights: 0, volumetric: pick.includes('volumetric') });
  aaaU.uAAA.value = t === 'off' ? 0 : 1;
  aaaU.uLook.value = t !== 'off' && Q.get('look') === 'film' ? 1 : 0;
}

let splitEl: HTMLDivElement | null = null;
function syncSplitUI() {
  const x = aaaU.uSplit.value;
  if (x <= 0.005 || x >= 0.995 || !aaa.on) {
    if (splitEl) splitEl.style.display = 'none';
    return;
  }
  if (!splitEl) {
    const el = document.createElement('div');
    el.id = 'wk-split';
    el.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:9999;font:600 12px/1 system-ui,sans-serif;user-select:none';
    el.innerHTML =
      '<div data-k="h" style="position:absolute;top:0;bottom:0;width:28px;margin-left:-14px;cursor:ew-resize;pointer-events:auto;display:flex;align-items:center;justify-content:center">' +
      '<div style="width:28px;height:28px;border-radius:50%;background:rgba(12,24,38,.85);border:1.5px solid #8ceaff;color:#dff8ff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 12px rgba(90,220,255,.6)">&lt;&gt;</div></div>' +
      '<div style="position:fixed;bottom:14px;left:14px;padding:6px 10px;border-radius:999px;background:rgba(10,14,22,.78);color:#cfd8e3;border:1px solid rgba(255,255,255,.18)">原版 1:1 WebGPU</div>' +
      '<div style="position:fixed;bottom:14px;right:14px;padding:6px 10px;border-radius:999px;background:rgba(10,24,38,.82);color:#9ef0ff;border:1px solid rgba(110,230,255,.45)">AAA 極致 WebGPU（按 \\ 切換）</div>';
    document.body.appendChild(el);
    const handle = el.querySelector('[data-k="h"]') as HTMLDivElement;
    let drag = false;
    const move = (cx: number) => {
      aaa.setSplit(Math.max(0.05, Math.min(0.95, cx / Math.max(1, innerWidth))));
    };
    handle.onpointerdown = e => {
      drag = true;
      handle.setPointerCapture(e.pointerId);
      e.stopPropagation();
    };
    handle.onpointermove = e => {
      if (drag) {
        move(e.clientX);
        e.stopPropagation();
      }
    };
    handle.onpointerup = e => {
      drag = false;
      e.stopPropagation();
    };
    splitEl = el;
  }
  splitEl.style.display = 'block';
  const handle = splitEl.querySelector('[data-k="h"]') as HTMLDivElement;
  handle.style.left = `${(x * 100).toFixed(2)}%`;
}

export const aaa = {
  u: aaaU,
  cfg: aaaCfg,
  isWebGPU: false,
  baseTier: 'off' as AAATier,
  get tier(): AAATier {
    return aaaCfg.tier;
  },
  get on(): boolean {
    return aaaU.uAAA.value > 0.5;
  },
  set(on: boolean) {
    if (on && PLAIN) return; // 著色器裡已經沒有那幾段
    applyTier(on ? (this.baseTier === 'off' ? 'desktop' : this.baseTier) : 'off');
    syncSplitUI();
  },
  setSplit(x: number) {
    aaaU.uSplit.value = Math.max(0, Math.min(1, x));
    syncSplitUI();
  },
  toggleSplit() {
    this.setSplit(aaaU.uSplit.value > 0.01 ? 0 : 0.5);
  },
  init(renderer: any) {
    this.isWebGPU = !!renderer?.backend?.isWebGPUBackend;
    let tier: AAATier = 'off';
    if (!PLAIN && (forceAAA || this.isWebGPU)) {
      if (GFX === QUALITY.ultra) tier = 'ultra';
      else if (forceAAA || (GFX === QUALITY.high && !TOUCH)) tier = 'desktop';
      else if (GFX === QUALITY.high)
        tier = 'mobile'; // 手機選精緻：地表、解析度、抗鋸齒照精緻，只是不加電腦才跑得動的那幾層（原版也沒有）
      else if (GFX === QUALITY.mid) tier = 'mobile';
      else tier = 'off';
    }
    this.baseTier = tier;
    applyTier(tier);
    if (initCompare && tier !== 'off') aaaU.uSplit.value = 0.5;
    syncSplitUI();
    addEventListener('keydown', e => {
      if (e.code === 'Backslash' && !e.repeat && this.on) this.toggleSplit();
    });
  },
};
